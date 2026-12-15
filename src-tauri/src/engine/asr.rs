//! Speech recognition inside the engine, on the CPU: no Python server and no GPU.
//!
//! Parakeet TDT is a transducer: every token it emits is tied to a stretch of audio,
//! so music, applause and room noise come out as nothing instead of the captions
//! Whisper invents ("[Música]", "Obrigado por assistir"). Whisper turbo stays here as
//! the comparison point and as a CPU fallback with the same weights as the server.

use super::models::{self, ArchiveSpec};
use super::source::PROCESS_RATE;
use anyhow::{anyhow, Result};
use sherpa_onnx::{OfflineModelConfig, OfflineRecognizer, OfflineRecognizerConfig, OfflineTransducerModelConfig, OfflineWhisperModelConfig};
use std::path::Path;

/// Below 0.1 s there is nothing to transcribe, and an empty stream must never reach the library.
const MIN_SAMPLES: usize = PROCESS_RATE as usize / 10;
/// Leaves the other cores to voice embeddings, the video decode and a local LLM.
const THREADS: i32 = 4;

pub struct Transcriber {
    recognizer: OfflineRecognizer,
    pub model: &'static str,
}

impl Transcriber {
    pub fn load(models_dir: &Path, id: &str, language: &str, on_status: &mut dyn FnMut(String)) -> Result<Self> {
        let spec = models::asr_model(id)?;
        let dir = models::ensure_archive(models_dir, &spec, on_status)?;
        let config = recognizer_config(&spec, &dir, language);
        let recognizer = OfflineRecognizer::create(&config).ok_or_else(|| anyhow!("failed to load speech recognition model {}", spec.label))?;
        Ok(Self { recognizer, model: spec.id })
    }

    /// Text for one clip at 16 kHz; empty for clips too short to hold a word.
    pub fn transcribe(&self, samples: &[f32]) -> String {
        if samples.len() < MIN_SAMPLES {
            return String::new();
        }
        let stream = self.recognizer.create_stream();
        stream.accept_waveform(PROCESS_RATE as i32, samples);
        self.recognizer.decode(&stream);
        stream.get_result().map(|r| r.text.trim().to_string()).unwrap_or_default()
    }
}

fn recognizer_config(spec: &ArchiveSpec, dir: &Path, language: &str) -> OfflineRecognizerConfig {
    let file = |name: &str| Some(dir.join(name).to_string_lossy().into_owned());
    let mut model_config = OfflineModelConfig { num_threads: THREADS, provider: Some("cpu".into()), ..Default::default() };
    match spec.id {
        "whisper-turbo" => {
            model_config.whisper = OfflineWhisperModelConfig {
                encoder: file("turbo-encoder.int8.onnx"),
                decoder: file("turbo-decoder.int8.onnx"),
                // Whisper detects badly on short clips; the debate language is known.
                language: Some(whisper_language(language).into()),
                task: Some("transcribe".into()),
                tail_paddings: -1,
                ..Default::default()
            };
            model_config.tokens = file("turbo-tokens.txt");
        }
        _ => {
            // Parakeet detects the language itself among its 25; `language` is not needed.
            model_config.transducer = OfflineTransducerModelConfig { encoder: file("encoder.int8.onnx"), decoder: file("decoder.int8.onnx"), joiner: file("joiner.int8.onnx") };
            model_config.tokens = file("tokens.txt");
            model_config.model_type = Some("nemo_transducer".into());
        }
    }
    OfflineRecognizerConfig { model_config, decoding_method: Some("greedy_search".into()), ..Default::default() }
}

/// "pt-BR" and "pt_br" are "pt" for Whisper; empty means Portuguese, the app's default.
fn whisper_language(language: &str) -> &str {
    let code = language.trim();
    let base = code.split(['-', '_']).next().unwrap_or("");
    if base.is_empty() { "pt" } else { base }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn whisper_gets_a_bare_language_code() {
        assert_eq!(whisper_language("pt-BR"), "pt");
        assert_eq!(whisper_language("en_us"), "en");
        assert_eq!(whisper_language(""), "pt");
    }

    #[test]
    fn each_model_points_at_its_own_files() {
        for spec in models::ASR_MODELS {
            let cfg = recognizer_config(spec, Path::new("/m"), "pt");
            let m = &cfg.model_config;
            let named = [&m.transducer.encoder, &m.transducer.decoder, &m.transducer.joiner, &m.whisper.encoder, &m.whisper.decoder, &m.tokens];
            for f in spec.files {
                assert!(named.iter().any(|p| p.as_deref().is_some_and(|p| p.ends_with(f))), "{} does not use {f}", spec.id);
            }
        }
    }

    /// Needs the unpacked model: TRETA_MODELS_DIR or ../models.
    #[test]
    #[ignore = "needs the downloaded speech recognition model"]
    fn tiny_and_silent_clips_are_empty() {
        let dir = std::env::var_os("TRETA_MODELS_DIR").map(std::path::PathBuf::from).unwrap_or_else(|| "../models".into());
        let t = Transcriber::load(&dir, "parakeet-tdt-v3", "pt", &mut |_| {}).unwrap();
        assert_eq!(t.transcribe(&[]), "");
        assert_eq!(t.transcribe(&[0.0; 100]), "");
        assert_eq!(t.transcribe(&vec![0.0; 32_000]), "");
    }
}
