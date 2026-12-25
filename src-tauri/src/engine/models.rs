//! Voice model catalogue: pinned URLs and SHA-256 so a tampered download is rejected.

use anyhow::{bail, Context, Result};
use sha2::{Digest, Sha256};
use std::fmt::Write as _;
use std::fs;
use std::io::{Read, Write as _};
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Copy)]
pub struct ModelSpec {
    pub id: &'static str,
    pub file: &'static str,
    pub url: &'static str,
    pub sha256: &'static str,
}

const BASE: &str = "https://github.com/k2-fsa/sherpa-onnx/releases/download";

pub const VAD: ModelSpec = ModelSpec {
    id: "silero-vad",
    file: "silero_vad.onnx",
    url: "asr-models/silero_vad.onnx",
    sha256: "9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6",
};

pub const EMBEDDINGS: &[ModelSpec] = &[
    ModelSpec {
        id: "wespeaker-resnet34",
        file: "wespeaker_en_voxceleb_resnet34_LM.onnx",
        url: "speaker-recongition-models/wespeaker_en_voxceleb_resnet34_LM.onnx",
        sha256: "ce2c5db3fb2c438f1d58de35577c951bc27ea0d41ef74968de4a480a1a59e39b",
    },
    ModelSpec {
        id: "3dspeaker-campplus",
        file: "3dspeaker_speech_campplus_sv_zh_en_16k-common_advanced.onnx",
        url: "speaker-recongition-models/3dspeaker_speech_campplus_sv_zh_en_16k-common_advanced.onnx",
        sha256: "53cab20ba8f2eb2f6e2d89ecc18e88ef3222169b61b4419cbc13666744a4574b",
    },
    ModelSpec {
        id: "nemo-titanet-small",
        file: "nemo_en_titanet_small.onnx",
        url: "speaker-recongition-models/nemo_en_titanet_small.onnx",
        sha256: "ad4a1802485d8b34c722d2a9d04249662f2ece5d28a7a039063ca22f515a789e",
    },
];

pub fn embedding(id: &str) -> Result<ModelSpec> {
    EMBEDDINGS.iter().copied().find(|m| m.id == id).with_context(|| format!("unknown voice model '{id}'"))
}

fn sha256_file(path: &Path) -> Result<String> {
    let mut f = fs::File::open(path)?;
    let mut h = Sha256::new();
    let mut buf = vec![0u8; 1 << 16];
    loop {
        let n = f.read(&mut buf)?;
        if n == 0 {
            break;
        }
        h.update(&buf[..n]);
    }
    Ok(hex(h))
}

/// Lowercase hex: sha2 0.11 (digest 0.11) returns a hybrid-array output, which no longer implements LowerHex.
fn hex(h: Sha256) -> String {
    h.finalize().iter().fold(String::with_capacity(64), |mut s, b| {
        let _ = write!(s, "{b:02x}");
        s
    })
}

/// Downloads `url` into `tmp` without holding it in memory and returns its SHA-256.
/// `on_progress` hears "35% de 487 MB" every 5%, when the server says how big the file is.
fn download(url: &str, tmp: &Path, timeout: std::time::Duration, on_progress: &mut dyn FnMut(String)) -> Result<String> {
    let got = fetch(url, tmp, timeout, on_progress);
    if got.is_err() {
        // Nothing resumes a partial file, and the next try uses another name: do not leave hundreds of MB behind.
        let _ = fs::remove_file(tmp);
    }
    got
}

fn fetch(url: &str, tmp: &Path, timeout: std::time::Duration, on_progress: &mut dyn FnMut(String)) -> Result<String> {
    let mut resp = reqwest::blocking::Client::builder()
        .connect_timeout(std::time::Duration::from_secs(30))
        .timeout(timeout)
        .build()?
        .get(url)
        .send()
        .and_then(|r| r.error_for_status())
        .with_context(|| format!("download failed: {url}"))?;
    let mut out = fs::File::create(tmp)?;
    let total = resp.content_length().filter(|&n| n > 0);
    let (mut h, mut done, mut shown) = (Sha256::new(), 0u64, 0);
    let mut buf = vec![0u8; 1 << 16];
    loop {
        let n = resp.read(&mut buf).with_context(|| format!("download interrupted: {url}"))?;
        if n == 0 {
            break;
        }
        out.write_all(&buf[..n])?;
        h.update(&buf[..n]);
        done += n as u64;
        if let Some(total) = total {
            let step = done * 20 / total;
            if step > shown {
                shown = step;
                on_progress(format!("{}% de {} MB", step * 5, total.div_ceil(1_000_000)));
            }
        }
    }
    Ok(hex(h))
}

/// Returns the verified local path, downloading the model first if needed.
pub fn ensure(dir: &Path, spec: &ModelSpec, on_status: &mut dyn FnMut(String)) -> Result<PathBuf> {
    fs::create_dir_all(dir).with_context(|| format!("cannot create {}", dir.display()))?;
    let path = dir.join(spec.file);
    if path.exists() && sha256_file(&path)? == spec.sha256 {
        return Ok(path);
    }
    let label = format!("Baixando modelo de voz {}…", spec.id);
    on_status(label.clone());
    let url = format!("{BASE}/{}", spec.url);
    // Per process: an engine still stopping must not write into the next one's download.
    let tmp = path.with_extension(format!("{}.part", std::process::id()));
    let got = download(&url, &tmp, std::time::Duration::from_secs(600), &mut |p| on_status(format!("{label} {p}")))?;
    if got != spec.sha256 {
        let _ = fs::remove_file(&tmp);
        bail!("checksum mismatch for {}: expected {}, got {got}", spec.file, spec.sha256);
    }
    fs::rename(&tmp, &path)?;
    Ok(path)
}

/// A model shipped as a `.tar.bz2` release asset: the archive is pinned by SHA-256 and
/// unpacked into `dir`, which must then hold every file in `files`.
#[derive(Debug, Clone, Copy)]
pub struct ArchiveSpec {
    pub id: &'static str,
    pub label: &'static str,
    pub dir: &'static str,
    pub url: &'static str,
    pub sha256: &'static str,
    pub files: &'static [&'static str],
}

/// Speech recognition models that run inside the engine, on the CPU.
pub const ASR_MODELS: &[ArchiveSpec] = &[
    // NVIDIA Parakeet TDT 0.6B v3 (CC-BY-4.0), 25 European languages including pt, int8.
    ArchiveSpec {
        id: "parakeet-tdt-v3",
        label: "Parakeet TDT 0.6B v3",
        dir: "sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8",
        url: "asr-models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8.tar.bz2",
        sha256: "a2bc508667e1016024d4a335627c1f3d866a0b9e70a2279fed299b18e756e3d1",
        files: &["encoder.int8.onnx", "decoder.int8.onnx", "joiner.int8.onnx", "tokens.txt"],
    },
    // Whisper large-v3-turbo (MIT), int8: the same weights as the Python server, on the CPU.
    ArchiveSpec {
        id: "whisper-turbo",
        label: "Whisper large-v3-turbo",
        dir: "sherpa-onnx-whisper-turbo",
        url: "asr-models/sherpa-onnx-whisper-turbo.tar.bz2",
        sha256: "b11acbbcd660b44a8e0df33724feb5aaa709cf65668f2823d59f656312544f22",
        files: &["turbo-encoder.int8.onnx", "turbo-decoder.int8.onnx", "turbo-tokens.txt"],
    },
];

pub fn asr_model(id: &str) -> Result<ArchiveSpec> {
    ASR_MODELS.iter().copied().find(|m| m.id == id).with_context(|| format!("unknown speech recognition model '{id}'"))
}

/// Returns the unpacked model folder, downloading and unpacking the archive first if needed.
/// The archive hash is checked once; afterwards a complete folder is trusted (hashing
/// hundreds of MB on every start would cost seconds).
pub fn ensure_archive(dir: &Path, spec: &ArchiveSpec, on_status: &mut dyn FnMut(String)) -> Result<PathBuf> {
    let target = dir.join(spec.dir);
    let complete = |t: &Path| spec.files.iter().all(|f| t.join(f).is_file());
    if complete(&target) {
        return Ok(target);
    }
    fs::create_dir_all(dir).with_context(|| format!("cannot create {}", dir.display()))?;
    let label = format!("Baixando o modelo de transcrição {} (só na primeira vez)…", spec.label);
    on_status(label.clone());
    let tmp = dir.join(format!("{}.{}.part", spec.dir, std::process::id()));
    let got = download(&format!("{BASE}/{}", spec.url), &tmp, std::time::Duration::from_secs(3600), &mut |p| on_status(format!("{label} {p}")))?;
    if got != spec.sha256 {
        let _ = fs::remove_file(&tmp);
        bail!("checksum mismatch for {}: expected {}, got {got}", spec.url, spec.sha256);
    }
    on_status(format!("Descompactando {}…", spec.label));
    // Unpacked beside the target and renamed at the end: a crash never leaves a half folder that looks complete.
    let staging = dir.join(format!("{}.{}.unpack", spec.dir, std::process::id()));
    let _ = fs::remove_dir_all(&staging);
    let unpacked = unpack(&tmp, &staging);
    let _ = fs::remove_file(&tmp);
    unpacked?;
    let inner = staging.join(spec.dir);
    if !complete(&inner) {
        let _ = fs::remove_dir_all(&staging);
        bail!("archive {} does not contain {:?}", spec.url, spec.files);
    }
    let _ = fs::remove_dir_all(&target);
    fs::rename(&inner, &target)?;
    let _ = fs::remove_dir_all(&staging);
    Ok(target)
}

fn unpack(archive: &Path, into: &Path) -> Result<()> {
    let file = fs::File::open(archive)?;
    let mut tar = tar::Archive::new(bzip2::read::BzDecoder::new(std::io::BufReader::new(file)));
    // `unpack` refuses entries that would land outside `into` (absolute paths, `..`).
    tar.unpack(into).with_context(|| format!("cannot unpack {}", archive.display()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn catalogue_ids_are_unique_and_hashes_well_formed() {
        let mut ids: Vec<_> = EMBEDDINGS.iter().map(|m| m.id).collect();
        ids.sort();
        ids.dedup();
        assert_eq!(ids.len(), EMBEDDINGS.len());
        for m in EMBEDDINGS.iter().chain([&VAD]) {
            assert_eq!(m.sha256.len(), 64);
            assert!(m.sha256.chars().all(|c| c.is_ascii_hexdigit()));
        }
        assert!(embedding("nope").is_err());
        for m in ASR_MODELS {
            assert_eq!(m.sha256.len(), 64);
            assert!(m.url.ends_with(".tar.bz2") && m.url.contains(m.dir) && !m.files.is_empty());
        }
        assert!(asr_model("parakeet-tdt-v3").is_ok() && asr_model("nope").is_err());
    }

    #[test]
    fn corrupted_local_file_is_detected_by_hash() {
        let dir = std::env::temp_dir().join(format!("treta-models-test-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let p = dir.join("x.onnx");
        fs::write(&p, b"not a model").unwrap();
        assert_ne!(sha256_file(&p).unwrap(), VAD.sha256);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn file_hash_is_lowercase_hex_of_sha256() {
        let dir = std::env::temp_dir().join(format!("treta-models-hex-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let p = dir.join("hello.txt");
        fs::write(&p, b"hello world").unwrap();
        // The catalogue pins lowercase hex digests, so the format must match them exactly.
        assert_eq!(sha256_file(&p).unwrap(), "b94d27b9934d3e08a52e52d7da7dabfac484efe37a5380ee9088f7ace2efcde9");
        let _ = fs::remove_dir_all(&dir);
    }

    /// A one-request HTTP server that declares `length` bytes and sends `body`.
    fn serve(length: usize, body: Vec<u8>) -> String {
        let server = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/model.onnx", server.local_addr().unwrap());
        std::thread::spawn(move || {
            let (mut client, _) = server.accept().unwrap();
            let _ = client.read(&mut [0u8; 4096]);
            let _ = write!(client, "HTTP/1.1 200 OK\r\nContent-Length: {length}\r\nConnection: close\r\n\r\n");
            let _ = client.write_all(&body);
        });
        url
    }

    #[test]
    fn a_download_reports_progress_and_hashes_what_it_wrote() {
        let tmp = std::env::temp_dir().join(format!("treta-models-progress-{}.part", std::process::id()));
        let body: Vec<u8> = (0..3_000_000u32).map(|i| i as u8).collect();
        let mut heard = Vec::new();
        let got = download(&serve(body.len(), body.clone()), &tmp, std::time::Duration::from_secs(20), &mut |p| heard.push(p)).unwrap();
        assert_eq!(fs::read(&tmp).unwrap(), body);
        assert_eq!(got, sha256_file(&tmp).unwrap());
        assert_eq!(heard.last().map(String::as_str), Some("100% de 3 MB"));
        assert!((2..=20).contains(&heard.len()), "one message every 5%, not one per block: {heard:?}");
        let _ = fs::remove_file(&tmp);
    }

    #[test]
    fn an_interrupted_download_is_an_error_and_leaves_no_file() {
        let tmp = std::env::temp_dir().join(format!("treta-models-cut-{}.part", std::process::id()));
        let err = download(&serve(1_000_000, vec![7; 100_000]), &tmp, std::time::Duration::from_secs(20), &mut |_| {}).unwrap_err();
        assert!(err.to_string().contains("download interrupted"), "{err:#}");
        assert!(!tmp.exists());
    }
}
