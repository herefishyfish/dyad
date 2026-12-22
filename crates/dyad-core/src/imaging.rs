use image::codecs::jpeg::JpegEncoder;
use image::imageops::FilterType;
use image::DynamicImage;
use std::path::Path;

/// Resize image bytes preserving aspect ratio (bounded by `max_dimension`) and encode as JPEG.
pub fn resize_to_jpeg_bytes(
    input_bytes: &[u8],
    max_dimension: u32,
    quality: u8,
) -> Result<Vec<u8>, String> {
    let img = image::load_from_memory(input_bytes)
        .map_err(|e| format!("Failed to decode image bytes: {e}"))?;
    encode_resized_jpeg(&img, max_dimension, quality)
}

/// Resize image bytes and write atomically to `dest_path`.
pub fn resize_bytes_to_jpeg_file(
    input_bytes: &[u8],
    dest_path: &str,
    max_dimension: u32,
    quality: u8,
) -> Result<(), String> {
    let jpeg = resize_to_jpeg_bytes(input_bytes, max_dimension, quality)?;
    write_atomic(dest_path, &jpeg)
}

/// Resize image file on disk and write atomically to `dest_path`.
pub fn resize_file_to_jpeg_file(
    src_path: &str,
    dest_path: &str,
    max_dimension: u32,
    quality: u8,
) -> Result<(), String> {
    let img = image::open(src_path)
        .map_err(|e| format!("Failed to open image '{src_path}': {e}"))?;
    let jpeg = encode_resized_jpeg(&img, max_dimension, quality)?;
    write_atomic(dest_path, &jpeg)
}

fn encode_resized_jpeg(
    img: &DynamicImage,
    max_dimension: u32,
    quality: u8,
) -> Result<Vec<u8>, String> {
    let target = max_dimension.max(1);
    let resized = if img.width() > target || img.height() > target {
        img.resize(target, target, FilterType::Lanczos3)
    } else {
        img.clone()
    };
    let rgb = resized.to_rgb8();
    let mut out = Vec::new();
    let mut encoder = JpegEncoder::new_with_quality(&mut out, quality.clamp(1, 100));
    encoder
        .encode(
            rgb.as_raw(),
            rgb.width(),
            rgb.height(),
            image::ExtendedColorType::Rgb8,
        )
        .map_err(|e| format!("JPEG encode failed: {e}"))?;
    Ok(out)
}

fn write_atomic(dest_path: &str, bytes: &[u8]) -> Result<(), String> {
    let dest = Path::new(dest_path);
    if let Some(parent) = dest.parent() {
        if !parent.as_os_str().is_empty() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create image output dir: {e}"))?;
        }
    }
    let tmp = dest.with_extension("jpg.tmp");
    std::fs::write(&tmp, bytes).map_err(|e| format!("Failed writing temp image: {e}"))?;
    std::fs::rename(&tmp, dest).map_err(|e| format!("Failed finalizing image '{dest_path}': {e}"))
}

/// Extracts a vibrant dominant RGB accent color (`#rrggbb`) from an image file,
/// suitable for Dyad's `followAlbumCoverColor`. Returns empty string if monochrome/unusable.
pub fn extract_accent_color_from_file(image_path: &str) -> Result<String, String> {
    let img = image::open(image_path)
        .map_err(|e| format!("Failed to open image '{image_path}': {e}"))?;
    Ok(extract_accent_color_from_image(&img))
}

/// Extracts a vibrant dominant RGB accent color (`#rrggbb`) from raw image bytes.
pub fn extract_accent_color_from_bytes(input_bytes: &[u8]) -> Result<String, String> {
    let img = image::load_from_memory(input_bytes)
        .map_err(|e| format!("Failed to decode image bytes: {e}"))?;
    Ok(extract_accent_color_from_image(&img))
}

fn rgb_to_hsl(r: u8, g: u8, b: u8) -> (f32, f32, f32) {
    let rf = r as f32 / 255.0;
    let gf = g as f32 / 255.0;
    let bf = b as f32 / 255.0;
    let max = rf.max(gf).max(bf);
    let min = rf.min(gf).min(bf);
    let l = (max + min) * 0.5;
    let delta = max - min;
    if delta < 1e-6 {
        return (0.0, 0.0, l);
    }
    let s = if l > 0.5 {
        delta / (2.0 - max - min)
    } else {
        delta / (max + min)
    };
    let h = if (max - rf).abs() < 1e-6 {
        ((gf - bf) / delta) + if gf < bf { 6.0 } else { 0.0 }
    } else if (max - gf).abs() < 1e-6 {
        ((bf - rf) / delta) + 2.0
    } else {
        ((rf - gf) / delta) + 4.0
    };
    (h * 60.0, s, l)
}

fn extract_accent_color_from_image(img: &DynamicImage) -> String {
    let small = img.resize_exact(64, 64, FilterType::Triangle).to_rgb8();

    // 24 hue buckets (15 deg each) x 4 saturation bands x 4 lightness bands = 384 buckets
    #[derive(Clone, Copy, Default)]
    struct Bucket {
        count: u32,
        r_sum: u64,
        g_sum: u64,
        b_sum: u64,
    }

    const H_BINS: usize = 24;
    const S_BINS: usize = 4;
    const L_BINS: usize = 4;
    let mut buckets = [Bucket::default(); H_BINS * S_BINS * L_BINS];
    let mut total_chromatic: u32 = 0;

    for pixel in small.pixels() {
        let [r, g, b] = pixel.0;
        let (h, s, l) = rgb_to_hsl(r, g, b);
        if s < 0.20 || l < 0.14 || l > 0.86 {
            continue;
        }
        let hb = ((h / 360.0) * H_BINS as f32).floor().clamp(0.0, (H_BINS - 1) as f32) as usize;
        let sb = (s * S_BINS as f32).floor().clamp(0.0, (S_BINS - 1) as f32) as usize;
        let lb = (l * L_BINS as f32).floor().clamp(0.0, (L_BINS - 1) as f32) as usize;
        let idx = (hb * S_BINS + sb) * L_BINS + lb;
        buckets[idx].count += 1;
        buckets[idx].r_sum += r as u64;
        buckets[idx].g_sum += g as u64;
        buckets[idx].b_sum += b as u64;
        total_chromatic += 1;
    }

    if total_chromatic == 0 {
        return String::new();
    }

    let max_pop = buckets.iter().map(|b| b.count).max().unwrap_or(1) as f32;
    let mut best_score = -1.0f32;
    let mut best_rgb = (0u8, 0u8, 0u8);

    for b in &buckets {
        if b.count == 0 {
            continue;
        }
        let r = (b.r_sum / b.count as u64) as u8;
        let g = (b.g_sum / b.count as u64) as u8;
        let bl = (b.b_sum / b.count as u64) as u8;
        let (_, s, l) = rgb_to_hsl(r, g, bl);

        // Vibrant-style score: favor strong saturation, mid-range lightness (~0.5), and population
        let sat_score = 1.0 - (1.0 - s).abs();
        let light_score = 1.0 - (l - 0.5).abs() * 1.8;
        let pop_score = (b.count as f32) / max_pop;
        let score = sat_score * 3.0 + light_score.max(0.0) * 6.0 + pop_score * 2.5;
        if score > best_score {
            best_score = score;
            best_rgb = (r, g, bl);
        }
    }

    format!("#{:02x}{:02x}{:02x}", best_rgb.0, best_rgb.1, best_rgb.2)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn resize_and_encode_jpeg_bounds_and_dominant_color() {
        let dir = tempdir().unwrap();
        let src = dir.path().join("cover_large.png");
        let dst = dir.path().join("cover_360.jpg");

        // Create a 1000x600 image with a vibrant magenta/pink dominant region + dark border
        let mut img = image::RgbImage::new(1000, 600);
        for (x, y, p) in img.enumerate_pixels_mut() {
            if x > 100 && x < 900 && y > 80 && y < 520 {
                *p = image::Rgb([233, 30, 99]); // #e91e63 vibrant pink
            } else {
                *p = image::Rgb([18, 18, 22]); // near-black border
            }
        }
        img.save(&src).unwrap();

        resize_file_to_jpeg_file(src.to_str().unwrap(), dst.to_str().unwrap(), 360, 80).unwrap();
        let out_img = image::open(&dst).unwrap();
        assert_eq!(out_img.width(), 360);
        assert_eq!(out_img.height(), 216); // preserves 1000:600 aspect ratio

        let hex = extract_accent_color_from_file(dst.to_str().unwrap()).unwrap();
        assert!(hex.starts_with('#') && hex.len() == 7, "got {hex}");
        let r = u8::from_str_radix(&hex[1..3], 16).unwrap();
        let g = u8::from_str_radix(&hex[3..5], 16).unwrap();
        let b = u8::from_str_radix(&hex[5..7], 16).unwrap();
        assert!(r > 200 && g < 60 && b > 70, "expected vibrant pink, got {hex}");
    }

    #[test]
    fn monochrome_image_returns_empty_accent() {
        let img = image::RgbImage::from_pixel(64, 64, image::Rgb([128, 128, 128]));
        let hex = extract_accent_color_from_image(&DynamicImage::ImageRgb8(img));
        assert_eq!(hex, "");
    }
}
