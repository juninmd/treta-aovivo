//! On-screen captions: broadcasts put the speaker's name and role in a lower third
//! (the "GC") while they talk. The engine sends the bottom of the frame taken for a
//! portrait; the app asks a vision model to read it. Nothing is read here: the strip
//! only has to look like it holds text.

use super::video::{FRAME_H, FRAME_W};
use anyhow::{Context, Result};
use base64::Engine as _;
use image::{imageops, RgbImage};

/// Lower thirds live in the bottom 40% of the picture.
const STRIP_FROM: f32 = 0.6;
/// Brightness step between neighbouring pixels that counts as a glyph edge.
const EDGE_STEP: i16 = 48;
/// Share of edge pixels: below, a flat background; above, texture (a crowd, foliage, noise).
const MIN_EDGES: f32 = 0.004;
const MAX_EDGES: f32 = 0.2;
/// Captions per voice: two that agree name it, a third breaks a tie.
pub const PER_SPEAKER: u32 = 3;

fn gray(p: &[u8]) -> i16 {
    ((p[0] as u32 * 299 + p[1] as u32 * 587 + p[2] as u32 * 114) / 1000) as i16
}

/// Share of horizontally adjacent pixel pairs in the strip with a sharp brightness step.
pub fn edge_share(rgb: &[u8]) -> f32 {
    let (w, h) = (FRAME_W as usize, FRAME_H as usize);
    let from = (h as f32 * STRIP_FROM) as usize;
    let mut edges = 0usize;
    for y in from..h {
        let row = &rgb[y * w * 3..(y + 1) * w * 3];
        edges += row.chunks_exact(3).collect::<Vec<_>>().windows(2).filter(|p| (gray(p[0]) - gray(p[1])).abs() >= EDGE_STEP).count();
    }
    edges as f32 / ((h - from) * (w - 1)) as f32
}

/// The bottom of a 640x360 RGB frame as a JPEG data URL, upscaled 2x for reading,
/// or None when it looks like it holds no text.
pub fn caption_strip(rgb: &[u8]) -> Result<Option<String>> {
    if rgb.len() != (FRAME_W * FRAME_H * 3) as usize {
        return Ok(None);
    }
    let share = edge_share(rgb);
    if !(MIN_EDGES..=MAX_EDGES).contains(&share) {
        return Ok(None);
    }
    let img = RgbImage::from_raw(FRAME_W, FRAME_H, rgb.to_vec()).context("frame buffer")?;
    let top = (FRAME_H as f32 * STRIP_FROM) as u32;
    let strip = imageops::crop_imm(&img, 0, top, FRAME_W, FRAME_H - top).to_image();
    let strip = imageops::resize(&strip, FRAME_W * 2, (FRAME_H - top) * 2, imageops::FilterType::CatmullRom);
    let mut jpeg = Vec::new();
    image::codecs::jpeg::JpegEncoder::new_with_quality(&mut jpeg, 85).encode_image(&strip)?;
    Ok(Some(format!("data:image/jpeg;base64,{}", base64::engine::general_purpose::STANDARD.encode(jpeg))))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn frame(paint: impl Fn(usize, usize) -> u8) -> Vec<u8> {
        let (w, h) = (FRAME_W as usize, FRAME_H as usize);
        (0..w * h).flat_map(|i| [paint(i % w, i / w); 3]).collect()
    }

    #[test]
    fn a_lower_third_with_text_is_sent_and_a_flat_or_noisy_one_is_not() {
        // Dark frame with a light caption bar holding glyph-like strokes.
        let caption = frame(|x, y| {
            let bar = (280..320).contains(&y) && (40..400).contains(&x);
            let glyph = bar && (290..310).contains(&y) && x % 9 < 3;
            if glyph { 20 } else if bar { 230 } else { 30 }
        });
        assert!(caption_strip(&caption).unwrap().is_some_and(|s| s.starts_with("data:image/jpeg;base64,")));
        assert!(caption_strip(&frame(|_, _| 30)).unwrap().is_none(), "flat background");
        assert!(caption_strip(&frame(|x, y| if (x + y) % 2 == 0 { 0 } else { 255 })).unwrap().is_none(), "texture everywhere");
        assert!(caption_strip(&[0; 10]).unwrap().is_none());
    }
}
