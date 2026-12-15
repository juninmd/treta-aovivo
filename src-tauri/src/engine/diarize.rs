//! Who spoke when inside one VAD segment: fixed-window voice embeddings,
//! label smoothing, and online clustering into speakers.

use super::cluster::{self, runs, smooth_labels, SpeakerClusters, UNKNOWN};
use super::source::PROCESS_RATE;
use super::SharedClusters;
use sherpa_onnx::SpeakerEmbeddingExtractor;

/// A speaker run inside one VAD segment, in samples relative to the segment.
pub(super) struct Run {
    pub speaker: usize,
    pub start: usize,
    pub end: usize,
    pub similarity: f32,
    pub is_new: bool,
    /// Several windows sounded like someone else: two people talking at once.
    pub overlap: bool,
}

/// Share of a run's windows that, before smoothing, matched another known
/// speaker. Crosstalk shows up as that disagreement (A B A B smoothed to A A A A).
const OVERLAP_SHARE: f32 = 0.2;

pub(super) fn contested(raw: &[usize], speaker: usize) -> bool {
    let other = raw.iter().filter(|&&l| l != UNKNOWN && l != speaker).count();
    other >= 2 && other as f32 >= raw.len() as f32 * OVERLAP_SHARE
}

/// Wall-time counters, printed to stderr when TRETA_PROFILE is set.
#[derive(Default)]
pub(super) struct Counters {
    pub embed: std::cell::Cell<(u128, u32)>,
    pub vad: std::cell::Cell<(u128, u32)>,
    pub asr: std::cell::Cell<(u128, u32)>,
}
pub(super) struct Prof<'a>(&'a std::cell::Cell<(u128, u32)>, std::time::Instant);
impl<'a> Prof<'a> {
    pub fn start(c: &'a std::cell::Cell<(u128, u32)>) -> Self {
        Prof(c, std::time::Instant::now())
    }
}
impl Drop for Prof<'_> {
    fn drop(&mut self) {
        let (t, n) = self.0.get();
        self.0.set((t + self.1.elapsed().as_micros(), n + 1));
    }
}

pub(super) struct Diarizer {
    pub prof: Counters,
    pub extractor: SpeakerEmbeddingExtractor,
    pub clusters: SharedClusters,
    pub window: f32,
}

/// Seconds of audio below which an embedding is too unreliable to open a speaker.
const MIN_NEW_SPEAKER_SECS: f32 = 2.0;

/// The VAD cuts speech at 12 s when it can; a segment this long means it never
/// found silence (background noise or music), so it may hold several voices.
const LONG_SEGMENT_SECS: f32 = 20.0;

impl Diarizer {
    pub fn embed(&self, samples: &[f32]) -> Option<Vec<f32>> {
        let _t = Prof::start(&self.prof.embed);
        let stream = self.extractor.create_stream()?;
        stream.accept_waveform(PROCESS_RATE as i32, samples);
        stream.input_finished();
        if !self.extractor.is_ready(&stream) {
            return None;
        }
        self.extractor.compute(&stream)
    }

    /// Splits one VAD segment into speaker runs: label fixed windows, smooth
    /// islands, then let each run's full embedding update (or open) a speaker.
    pub fn split(&self, samples: &[f32]) -> Vec<Run> {
        let sr = PROCESS_RATE as usize;
        let win = (self.window * sr as f32) as usize;
        let bounds: Vec<(usize, usize)> = if samples.len() < win * 2 {
            vec![(0, samples.len())]
        } else {
            let n = samples.len() / win;
            (0..n).map(|i| (i * win, if i + 1 == n { samples.len() } else { (i + 1) * win })).collect()
        };
        // One embedding per window; a run's embedding is the mean of its windows,
        // so no audio is embedded twice.
        let embeddings: Vec<Option<Vec<f32>>> = bounds.iter().map(|&(a, b)| self.embed(&samples[a..b]).map(|e| cluster::normalize(&e))).collect();
        let mut clusters = self.clusters.lock().expect("clusters lock");
        let window_secs = self.window;
        // Only a segment the VAD failed to cut (continuous noise or music) is split among
        // new voices; in a normal turn, 1.5 s windows are too noisy to open speakers.
        let long = samples.len() as f32 / sr as f32 >= LONG_SEGMENT_SECS;
        let mut labels = window_labels(&clusters, &embeddings, window_secs, long);
        let raw = labels.clone();
        smooth_labels(&mut labels);
        let mut out: Vec<Run> = Vec::new();
        for (label, i, j) in runs(&labels) {
            let (a, b) = (bounds[i].0, bounds[j - 1].1);
            let secs = (b - a) as f32 / sr as f32;
            let Some(e) = mean_embedding(&embeddings[i..j]) else { continue };
            let assignment = if label == UNKNOWN || label >= clusters.slots() {
                clusters.assign(&e, secs, secs >= MIN_NEW_SPEAKER_SECS)
            } else {
                let sim = clusters.classify(&e).map(|(_, s)| s).unwrap_or(0.0);
                clusters.update(label, &e, secs);
                cluster::Assignment { speaker: label, similarity: sim, is_new: false }
            };
            let speaker = clusters.resolve(assignment.speaker);
            let resolved: Vec<usize> = raw[i..j].iter().map(|&l| if l == UNKNOWN { l } else { clusters.resolve(l) }).collect();
            let overlap = contested(&resolved, speaker);
            match out.last_mut() {
                Some(r) if r.speaker == speaker => {
                    r.end = b;
                    r.overlap |= overlap;
                }
                _ => out.push(Run { speaker, start: a, end: b, similarity: assignment.similarity, is_new: assignment.is_new, overlap }),
            }
        }
        out
    }
}

/// Rejoins back-to-back runs of the same voice. The noise gate cuts a segment at every
/// pause before knowing who spoke; when both sides are the same person, the cut only
/// split their sentence, and the recognizer reads a whole sentence better than halves.
pub(super) fn join_same_speaker(runs: Vec<Run>) -> Vec<Run> {
    let mut out: Vec<Run> = Vec::with_capacity(runs.len());
    for r in runs {
        match out.last_mut() {
            Some(last) if last.speaker == r.speaker && last.end == r.start => {
                last.end = r.end;
                last.overlap |= r.overlap;
                last.is_new |= r.is_new;
            }
            _ => out.push(r),
        }
    }
    out
}

/// Labels each window with a known speaker, or with a provisional id when it
/// matches none. Unknown windows are clustered among themselves, so a segment
/// that holds several new voices (the first minute of a stream, or a debate over
/// background noise that the VAD never cuts) is split instead of becoming one voice.
/// Provisional ids are `>= clusters.slots()`; windows without an embedding stay UNKNOWN.
pub(super) fn window_labels(clusters: &SpeakerClusters, embeddings: &[Option<Vec<f32>>], window_secs: f32, split_unknown: bool) -> Vec<usize> {
    let mut scratch = clusters.clone();
    embeddings
        .iter()
        .map(|e| {
            let Some(e) = e else { return UNKNOWN };
            match clusters.classify(e) {
                Some((id, sim)) if sim >= clusters.threshold => id,
                _ if !split_unknown => UNKNOWN,
                _ => {
                    let a = scratch.assign(e, window_secs, true);
                    let id = scratch.resolve(a.speaker);
                    // A full scratch may fall back to a known voice below threshold: not a match.
                    if id >= clusters.slots() { id } else { UNKNOWN }
                }
            }
        })
        .collect()
}

fn mean_embedding(window_embeddings: &[Option<Vec<f32>>]) -> Option<Vec<f32>> {
    let mut it = window_embeddings.iter().flatten();
    let mut sum = it.next()?.clone();
    for e in it {
        sum.iter_mut().zip(e).for_each(|(x, y)| *x += y);
    }
    Some(cluster::normalize(&sum))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cuts_inside_one_voice_are_rejoined_and_speaker_changes_kept() {
        let run = |speaker, start, end| Run { speaker, start, end, similarity: 0.8, is_new: false, overlap: false };
        let joined = join_same_speaker(vec![run(0, 0, 10), Run { overlap: true, ..run(0, 10, 20) }, run(1, 20, 30), run(1, 35, 40)]);
        let spans: Vec<_> = joined.iter().map(|r| (r.speaker, r.start, r.end, r.overlap)).collect();
        assert_eq!(spans, vec![(0, 0, 20, true), (1, 20, 30, false), (1, 35, 40, false)], "a gap means separate clips");
    }

    #[test]
    fn crosstalk_is_flagged_but_a_stray_window_is_not() {
        let (a, b) = (0usize, 1usize);
        assert!(contested(&[a, b, a, b, a, a, b, a, a, a], a), "alternating voices inside one run");
        assert!(!contested(&[a, a, b, a, a, a, a, a, a, a], a), "one noisy window");
        assert!(!contested(&[a, UNKNOWN, UNKNOWN, a, a], a), "unknown windows are not another speaker");
        assert!(!contested(&[], a));
    }

    fn voice(seed: usize) -> Option<Vec<f32>> {
        Some(cluster::normalize(&(0..16).map(|i| if i % 4 == seed { 1.0 } else { 0.05 }).collect::<Vec<f32>>()))
    }

    #[test]
    fn a_long_segment_with_two_new_voices_is_not_one_voice() {
        // First minute of a noisy stream: no speaker known yet, VAD never cut.
        let clusters = SpeakerClusters::new(0.55, 4);
        let windows = [voice(0), voice(0), voice(0), voice(1), voice(1), voice(1), None];
        let labels = window_labels(&clusters, &windows, 1.5, true);
        assert_eq!(labels[0], labels[2]);
        assert_eq!(labels[3], labels[5]);
        assert_ne!(labels[0], labels[3], "two voices must get two provisional labels");
        assert!(labels[..6].iter().all(|&l| l != UNKNOWN && l >= clusters.slots()));
        assert_eq!(labels[6], UNKNOWN, "a window without embedding stays unknown");
    }

    #[test]
    fn known_voices_keep_their_ids_and_short_segments_are_not_split() {
        let mut clusters = SpeakerClusters::new(0.55, 4);
        let known = clusters.assign(voice(2).as_ref().unwrap(), 5.0, true).speaker;
        let windows = [voice(2), voice(0), voice(1)];
        assert_eq!(window_labels(&clusters, &windows, 1.5, true)[0], known);
        assert_eq!(window_labels(&clusters, &windows, 1.5, false), vec![known, UNKNOWN, UNKNOWN]);
    }
}

#[cfg(test)]
mod ffi_tests {
    //! Probes sherpa-onnx with degenerate input: a C++ exception crossing FFI
    //! aborts the whole process, so these inputs must never reach the library.
    //! Needs the voice models: TRETA_MODELS_DIR or ../models.
    use super::*;
    use crate::engine::{cluster::SpeakerClusters, models};
    use sherpa_onnx::{SileroVadModelConfig, SpeakerEmbeddingExtractorConfig, VadModelConfig, VoiceActivityDetector};
    use std::path::PathBuf;
    use std::sync::{Arc, Mutex};

    fn models() -> PathBuf {
        std::env::var_os("TRETA_MODELS_DIR").map(PathBuf::from).unwrap_or_else(|| PathBuf::from("../models"))
    }

    #[test]
    #[ignore = "needs downloaded voice models"]
    fn embedding_survives_tiny_clips() {
        let dir = models();
        let spec = models::embedding("3dspeaker-campplus").unwrap();
        let path = models::ensure(&dir, &spec, &mut |_| {}).unwrap();
        let ex = SpeakerEmbeddingExtractor::create(&SpeakerEmbeddingExtractorConfig { model: Some(path.to_string_lossy().into_owned()), num_threads: 1, ..Default::default() }).unwrap();
        let d = Diarizer { prof: Counters::default(), extractor: ex, clusters: Arc::new(Mutex::new(SpeakerClusters::new(0.5, 4))), window: 1.5 };
        for n in [0usize, 1, 100, 400, 800, 1600, 4000] {
            eprintln!("embed {n} samples -> {:?}", d.embed(&vec![0.01; n]).map(|e| e.len()));
        }
        for n in [0usize, 1, 100, 4000, 40_000] {
            eprintln!("split {n} samples -> {} runs", d.split(&vec![0.01; n]).len());
        }
    }

    #[test]
    #[ignore = "needs downloaded voice models"]
    fn vad_survives_empty_and_odd_chunks() {
        let path = models::ensure(&models(), &models::VAD, &mut |_| {}).unwrap();
        let vad = VoiceActivityDetector::create(
            &VadModelConfig {
                silero_vad: SileroVadModelConfig { model: Some(path.to_string_lossy().into_owned()), threshold: 0.5, min_silence_duration: 0.35, min_speech_duration: 0.25, window_size: 512, max_speech_duration: 12.0 },
                sample_rate: 16_000,
                num_threads: 1,
                ..Default::default()
            },
            60.0,
        )
        .unwrap();
        for n in [1usize, 7, 511, 513, 1600, 3199] {
            eprintln!("vad chunk {n}");
            vad.accept_waveform(&vec![0.1; n]);
        }
        eprintln!("vad empty chunk");
        vad.accept_waveform(&[]);
        eprintln!("vad survived");
    }
}
