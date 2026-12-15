//! Splits a VAD segment at pauses measured against its own noise floor.
//!
//! Silero answers "is there a voice?", and over constant noise (TV audio, a hum,
//! background music) it keeps answering yes through the pauses between turns: the
//! segment runs on until `max_speech_duration` and holds several people. The pause
//! is still there in the energy, a few dB above the noise instead of near zero. So
//! the floor is measured per segment (its quietest pause-long stretch) and only
//! what rises 12 dB over it, and over about -50 dBFS, counts as speech. Same rule
//! Mika uses to trim clips before its local recognizers (`stt_cleanup.rs`).

use super::source::PROCESS_RATE;

/// 32 ms, the Silero window.
const FRAME: usize = 512;
/// Active frames sit 2x (+6 dB) above the floor (Mika trims at +12 dB, but a cut here
/// must also hold at the 10-15 dB SNR of a noisy stream, where +12 dB eats quiet syllables)…
const OVER_FLOOR: f32 = 2.0;
/// …and never below about -50 dBFS RMS, so near-silence is never "speech".
const MIN_ACTIVE_RMS: f32 = 0.003;
/// Pieces shorter than this are not cut off (the diarizer opens no voice under 2 s).
const MIN_PIECE_SECS: f32 = 2.0;

fn frame_rms(samples: &[f32]) -> Vec<f32> {
    samples.chunks(FRAME).map(|f| (f.iter().map(|x| x * x).sum::<f32>() / f.len() as f32).sqrt()).collect()
}

/// Cuts `samples` into consecutive ranges at the middle of every pause where the
/// energy stays at the floor for at least `min_pause` seconds. Nothing is dropped:
/// the ranges cover the whole segment, so a wrong cut only splits a turn in two.
pub fn speech_spans(samples: &[f32], min_pause: f32) -> Vec<(usize, usize)> {
    let whole = vec![(0, samples.len())];
    let rms = frame_rms(samples);
    let min_pause_frames = ((min_pause * PROCESS_RATE as f32) / FRAME as f32).ceil() as usize;
    if rms.len() < min_pause_frames * 3 {
        return whole;
    }
    // The floor is the quietest stretch as long as a pause: if the segment holds a pause,
    // that stretch is it (noise alone), however short it is next to the speech.
    let floor = rms.windows(min_pause_frames).map(|w| w.iter().sum::<f32>() / w.len() as f32).fold(f32::INFINITY, f32::min);
    let threshold = (floor * OVER_FLOOR).max(MIN_ACTIVE_RMS);
    let active: Vec<bool> = rms.iter().map(|&r| r > threshold).collect();
    let mut cuts = Vec::new();
    let mut i = active.iter().position(|&a| a).unwrap_or(active.len());
    while i < active.len() {
        if active[i] {
            i += 1;
            continue;
        }
        let start = i;
        while i < active.len() && !active[i] {
            i += 1;
        }
        // A pause before the end of the segment, not the trailing silence.
        if i < active.len() && i - start >= min_pause_frames {
            cuts.push((start + i) / 2 * FRAME);
        }
    }
    // A piece too short for a reliable voice embedding would be guessed, not recognised.
    let min_piece = (MIN_PIECE_SECS * PROCESS_RATE as f32) as usize;
    let mut out = Vec::with_capacity(cuts.len() + 1);
    let mut from = 0;
    for c in cuts {
        if c - from >= min_piece && samples.len() - c >= min_piece {
            out.push((from, c));
            from = c;
        }
    }
    out.push((from, samples.len()));
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    const SR: usize = PROCESS_RATE as usize;

    /// Deterministic noise in [-amp, amp].
    fn noise(n: usize, amp: f32, seed: u32) -> Vec<f32> {
        let mut x = seed.wrapping_mul(2_654_435_761).max(1);
        (0..n)
            .map(|_| {
                x ^= x << 13;
                x ^= x >> 17;
                x ^= x << 5;
                (x as f32 / u32::MAX as f32 * 2.0 - 1.0) * amp
            })
            .collect()
    }

    /// Voice-like: a carrier with a syllable envelope (about 4 per second).
    fn tone(n: usize, amp: f32) -> Vec<f32> {
        (0..n).map(|i| (i as f32 * 0.07).sin() * amp * (0.5 + 0.5 * (i as f32 * std::f32::consts::PI * 4.0 / SR as f32).sin().abs())).collect()
    }

    fn add(a: &mut [f32], at: usize, b: &[f32]) {
        a[at..at + b.len()].iter_mut().zip(b).for_each(|(x, y)| *x += y);
    }

    #[test]
    fn turns_over_constant_noise_are_split_at_the_pause() {
        // 3 s voice, 0.6 s of noise only, 3 s voice: the VAD hands this over as one segment.
        let mut s = noise(SR * 66 / 10, 0.03, 1);
        add(&mut s, 0, &tone(SR * 3, 0.3));
        add(&mut s, SR * 36 / 10, &tone(SR * 3, 0.3));
        let spans = speech_spans(&s, 0.35);
        assert_eq!(spans.len(), 2, "{spans:?}");
        let cut = spans[0].1 as f32 / SR as f32;
        assert!((3.1..3.5).contains(&cut), "cut in the middle of the pause, got {cut}");
        assert_eq!((spans[0].0, spans[1].0, spans[1].1), (0, spans[0].1, s.len()), "nothing is dropped");
    }

    #[test]
    fn continuous_speech_and_short_gaps_stay_whole() {
        let s = tone(SR * 5, 0.3);
        assert_eq!(speech_spans(&s, 0.35), vec![(0, s.len())]);
        // A 0.2 s gap between words is not a pause.
        let mut g = tone(SR * 5, 0.3);
        g[SR * 2..SR * 22 / 10].iter_mut().for_each(|x| *x = 0.0);
        assert_eq!(speech_spans(&g, 0.35), vec![(0, g.len())]);
    }

    #[test]
    fn noise_alone_and_tiny_input_come_back_whole() {
        let n = noise(SR * 4, 0.02, 2);
        assert_eq!(speech_spans(&n, 0.35), vec![(0, n.len())]);
        assert_eq!(speech_spans(&[], 0.35), vec![(0, 0)]);
        assert_eq!(speech_spans(&[0.5; 100], 0.35), vec![(0, 100)]);
    }
}
