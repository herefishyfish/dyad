use lofty::config::WriteOptions;
use lofty::file::{AudioFile, TaggedFileExt};
use lofty::picture::{MimeType, Picture, PictureType};
use lofty::probe::Probe;
use lofty::tag::items::popularimeter::{Popularimeter, StarRating};
use lofty::tag::{Accessor, ItemKey, ItemValue, Tag, TagExt, TagItem};
use serde::{Deserialize, Serialize};
use std::path::Path;

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct TrackMetadata {
    pub path: String,
    pub bit_rate: u32,
    pub sample_rate: u32,
    pub duration_in_milliseconds: u64,
    pub mime_type: String,
    pub title: String,
    pub album: String,
    pub album_artists: Vec<String>,
    pub artists: Vec<String>,
    pub genres: Vec<String>,
    pub comment: String,
    pub grouping: String,
    pub year: u32,
    pub track_number: u32,
    pub track_count: u32,
    pub disc_number: u32,
    pub disc_count: u32,
    pub lyrics: String,
    pub rating: u8, // 0..10 Dyad NewRating scale
    pub composers: Vec<String>,
    pub conductor: String,
    pub beats_per_minute: u32,
    pub replay_gain_track_gain: f64,
    pub replay_gain_track_peak: f64,
    pub replay_gain_album_gain: f64,
    pub replay_gain_album_peak: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub picture_base64: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct TrackMetadataPatch {
    pub title: Option<Option<String>>,
    pub artists: Option<Vec<String>>,
    pub album: Option<Option<String>>,
    pub album_artists: Option<Vec<String>>,
    pub genres: Option<Vec<String>>,
    pub year: Option<Option<u32>>,
    pub track_number: Option<Option<u32>>,
    pub track_count: Option<Option<u32>>,
    pub disc_number: Option<Option<u32>>,
    pub disc_count: Option<Option<u32>>,
    pub grouping: Option<Option<String>>,
    pub comment: Option<Option<String>>,
    pub composers: Option<Vec<String>>,
    pub conductor: Option<Option<String>>,
    pub beats_per_minute: Option<Option<u32>>,
    pub lyrics: Option<Option<String>>,
    pub rating: Option<u8>,
    /// None = leave picture untouched; Some(None) = remove picture; Some(Some(b64)) = set picture
    pub picture_base64: Option<Option<String>>,
}

/// Maps ID3v2 POPM raw byte (0..255) to Dyad 0..10 NewRating scale (matches RatingConverter).
pub fn popm_to_dyad_rating(popm: u8) -> u8 {
    match popm {
        0 => 0,
        1..=12 => 1,
        13..=53 => 2,
        54..=63 => 3,
        64..=117 => 4,
        118..=127 => 5,
        128..=185 => 6,
        186..=195 => 7,
        196..=241 => 8,
        242..=254 => 9,
        255 => 10,
    }
}

/// Maps Dyad 0..10 NewRating to WMP-compatible POPM byte (0..255).
pub fn dyad_rating_to_popm(rating: u8) -> u8 {
    match rating {
        0 => 0,
        1 => 1,
        2 => 13,
        3 => 54,
        4 => 64,
        5 => 118,
        6 => 128,
        7 => 186,
        8 => 196,
        9 => 242,
        _ => 255,
    }
}

fn parse_replaygain_number(raw: &str) -> Option<f64> {
    let cleaned = raw
        .trim()
        .trim_end_matches("dB")
        .trim_end_matches("db")
        .trim_end_matches("DB")
        .trim();
    cleaned.parse::<f64>().ok().filter(|v| v.is_finite())
}

fn collect_multi(tag: &Tag, keys: &[ItemKey]) -> Vec<String> {
    let mut out = Vec::new();
    for key in keys {
        for s in tag.get_strings(*key) {
            let trimmed = s.trim();
            if !trimmed.is_empty() && !out.iter().any(|x| x == trimmed) {
                out.push(trimmed.to_string());
            }
        }
    }
    out
}

fn read_rating(tag: &Tag) -> u8 {
    // 1. Check standard Popularimeter (lofty parses ID3v2 POPM, Vorbis RATING/FMPS, MP4 rate, etc.)
    if let Some(popm) = tag.ratings().next() {
        let stars: u8 = popm.rating.into();
        return (stars.saturating_mul(2)).min(10);
    }

    // 2. Fallback raw Popularimeter text item
    if let Some(raw) = tag.get_string(ItemKey::Popularimeter) {
        if let Ok(v) = raw.trim().parse::<u8>() {
            return popm_to_dyad_rating(v);
        }
    }

    0
}

fn write_rating(tag: &mut Tag, rating: u8) {
    let clamped = rating.min(10);
    tag.remove_key(ItemKey::Popularimeter);

    if clamped == 0 {
        return;
    }

    // Map 0..10 Dyad rating to 1..5 StarRating via Windows Media Player POPM mapping
    let stars_num = ((clamped + 1) / 2).clamp(1, 5);
    if let Ok(star) = StarRating::try_from(stars_num) {
        let popm = Popularimeter::windows_media_player(star, 0);
        tag.insert_text(ItemKey::Popularimeter, popm.to_string());
    }
}

fn mime_for_extension(path: &Path) -> String {
    match path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .as_deref()
    {
        Some("mp3") => "audio/mpeg",
        Some("flac") => "audio/flac",
        Some("ogg") => "audio/ogg",
        Some("opus") => "audio/opus",
        Some("m4a") | Some("mp4") => "audio/mp4",
        Some("aac") => "audio/aac",
        Some("wav") => "audio/wav",
        Some("aiff") | Some("aif") => "audio/aiff",
        Some("wma") => "audio/x-ms-wma",
        _ => "application/octet-stream",
    }
    .to_string()
}

pub fn read_metadata(file_path: &str, skip_picture: bool) -> Result<TrackMetadata, String> {
    let path = Path::new(file_path);
    let tagged_file = Probe::open(path)
        .map_err(|e| format!("Failed to open audio file '{file_path}': {e}"))?
        .guess_file_type()
        .map_err(|e| format!("Failed to probe audio file type '{file_path}': {e}"))?
        .read()
        .map_err(|e| format!("Failed to read audio metadata '{file_path}': {e}"))?;

    let props = tagged_file.properties();
    let mut meta = TrackMetadata {
        path: file_path.to_string(),
        bit_rate: props.audio_bitrate().or_else(|| props.overall_bitrate()).unwrap_or(0),
        sample_rate: props.sample_rate().unwrap_or(0),
        duration_in_milliseconds: props.duration().as_millis() as u64,
        mime_type: mime_for_extension(path),
        ..Default::default()
    };

    if let Some(tag) = tagged_file
        .primary_tag()
        .or_else(|| tagged_file.first_tag())
    {
        meta.title = tag.title().map(|s| s.into_owned()).unwrap_or_default();
        meta.album = tag.album().map(|s| s.into_owned()).unwrap_or_default();
        meta.artists = collect_multi(tag, &[ItemKey::TrackArtist, ItemKey::TrackArtists]);
        if meta.artists.is_empty() {
            if let Some(a) = tag.artist() {
                if !a.trim().is_empty() {
                    meta.artists.push(a.into_owned());
                }
            }
        }
        meta.album_artists = collect_multi(tag, &[ItemKey::AlbumArtist, ItemKey::AlbumArtists]);
        meta.genres = collect_multi(tag, &[ItemKey::Genre]);
        meta.comment = tag.comment().map(|s| s.into_owned()).unwrap_or_default();
        meta.grouping = tag
            .get_string(ItemKey::ContentGroup)
            .or_else(|| tag.get_string(ItemKey::AppleId3v2ContentGroup))
            .unwrap_or_default()
            .to_string();
        meta.year = tag.date().map(|d| d.year as u32).unwrap_or(0);
        meta.track_number = tag.track().unwrap_or(0);
        meta.track_count = tag.track_total().unwrap_or(0);
        meta.disc_number = tag.disk().unwrap_or(0);
        meta.disc_count = tag.disk_total().unwrap_or(0);
        meta.lyrics = tag
            .get_string(ItemKey::Lyrics)
            .or_else(|| tag.get_string(ItemKey::UnsyncLyrics))
            .unwrap_or_default()
            .to_string();
        meta.composers = collect_multi(tag, &[ItemKey::Composer]);
        meta.conductor = tag
            .get_string(ItemKey::Conductor)
            .unwrap_or_default()
            .to_string();
        meta.beats_per_minute = tag
            .get_string(ItemKey::IntegerBpm)
            .or_else(|| tag.get_string(ItemKey::Bpm))
            .and_then(|s| s.trim().parse::<f64>().ok())
            .map(|v| v.round().max(0.0) as u32)
            .unwrap_or(0);
        meta.rating = read_rating(tag);

        meta.replay_gain_track_gain = tag
            .get_string(ItemKey::ReplayGainTrackGain)
            .and_then(parse_replaygain_number)
            .unwrap_or(0.0);
        meta.replay_gain_track_peak = tag
            .get_string(ItemKey::ReplayGainTrackPeak)
            .and_then(parse_replaygain_number)
            .unwrap_or(0.0);
        meta.replay_gain_album_gain = tag
            .get_string(ItemKey::ReplayGainAlbumGain)
            .and_then(parse_replaygain_number)
            .unwrap_or(0.0);
        meta.replay_gain_album_peak = tag
            .get_string(ItemKey::ReplayGainAlbumPeak)
            .and_then(parse_replaygain_number)
            .unwrap_or(0.0);

        if !skip_picture {
            let pic = tag
                .pictures()
                .iter()
                .find(|p| p.pic_type() == PictureType::CoverFront)
                .or_else(|| tag.pictures().first());
            if let Some(p) = pic {
                use base64::Engine;
                meta.picture_base64 =
                    Some(base64::engine::general_purpose::STANDARD.encode(p.data()));
            }
        }
    }

    Ok(meta)
}

pub fn read_embedded_picture(file_path: &str) -> Result<Option<Vec<u8>>, String> {
    let path = Path::new(file_path);
    let tagged_file = Probe::open(path)
        .map_err(|e| format!("Failed to open audio file '{file_path}': {e}"))?
        .guess_file_type()
        .map_err(|e| format!("Failed to probe audio file type '{file_path}': {e}"))?
        .read()
        .map_err(|e| format!("Failed to read audio tags '{file_path}': {e}"))?;

    if let Some(tag) = tagged_file
        .primary_tag()
        .or_else(|| tagged_file.first_tag())
    {
        let pic = tag
            .pictures()
            .iter()
            .find(|p| p.pic_type() == PictureType::CoverFront)
            .or_else(|| tag.pictures().first());
        if let Some(p) = pic {
            return Ok(Some(p.data().to_vec()));
        }
    }
    Ok(None)
}

fn set_optional_text(tag: &mut Tag, key: ItemKey, value: Option<String>) {
    tag.remove_key(key);
    if let Some(v) = value {
        if !v.is_empty() {
            tag.insert_text(key, v);
        }
    }
}

fn set_multi_text(tag: &mut Tag, key: ItemKey, values: &[String]) {
    tag.remove_key(key);
    for v in values {
        let trimmed = v.trim();
        if !trimmed.is_empty() {
            tag.push(TagItem::new(key, ItemValue::Text(trimmed.to_string())));
        }
    }
}

fn guess_picture_mime(bytes: &[u8]) -> MimeType {
    if bytes.len() >= 8 && &bytes[..8] == b"\x89PNG\r\n\x1a\n" {
        MimeType::Png
    } else if bytes.len() >= 4 && &bytes[..4] == b"RIFF" {
        MimeType::Unknown("image/webp".to_string())
    } else if bytes.len() >= 6 && (&bytes[..6] == b"GIF87a" || &bytes[..6] == b"GIF89a") {
        MimeType::Gif
    } else {
        MimeType::Jpeg
    }
}

pub fn write_metadata(
    file_path: &str,
    patch: &TrackMetadataPatch,
    picture_override: Option<Option<&[u8]>>,
) -> Result<(), String> {
    let path = Path::new(file_path);
    let mut tagged_file = Probe::open(path)
        .map_err(|e| format!("Failed to open audio file '{file_path}': {e}"))?
        .guess_file_type()
        .map_err(|e| format!("Failed to probe audio file type '{file_path}': {e}"))?
        .read()
        .map_err(|e| format!("Failed to read audio metadata '{file_path}': {e}"))?;

    let tag_type = tagged_file.primary_tag_type();
    if tagged_file.primary_tag().is_none() {
        tagged_file.insert_tag(Tag::new(tag_type));
    }

    let tag = tagged_file
        .primary_tag_mut()
        .ok_or_else(|| "Unable to obtain primary tag for writing".to_string())?;

    if let Some(ref title) = patch.title {
        match title {
            Some(t) if !t.is_empty() => tag.set_title(t.clone()),
            _ => tag.remove_title(),
        }
    }
    if let Some(ref artists) = patch.artists {
        tag.remove_key(ItemKey::TrackArtists);
        set_multi_text(tag, ItemKey::TrackArtist, artists);
    }
    if let Some(ref album) = patch.album {
        match album {
            Some(a) if !a.is_empty() => tag.set_album(a.clone()),
            _ => tag.remove_album(),
        }
    }
    if let Some(ref album_artists) = patch.album_artists {
        tag.remove_key(ItemKey::AlbumArtists);
        set_multi_text(tag, ItemKey::AlbumArtist, album_artists);
    }
    if let Some(ref genres) = patch.genres {
        set_multi_text(tag, ItemKey::Genre, genres);
    }
    if let Some(ref year) = patch.year {
        match year {
            Some(y) if *y > 0 => tag.set_date(lofty::tag::items::Timestamp {
                year: (*y).min(u16::MAX as u32) as u16,
                ..Default::default()
            }),
            _ => tag.remove_date(),
        }
    }
    if let Some(ref track_number) = patch.track_number {
        match track_number {
            Some(n) if *n > 0 => tag.set_track(*n),
            _ => tag.remove_track(),
        }
    }
    if let Some(ref track_count) = patch.track_count {
        match track_count {
            Some(n) if *n > 0 => tag.set_track_total(*n),
            _ => tag.remove_track_total(),
        }
    }
    if let Some(ref disc_number) = patch.disc_number {
        match disc_number {
            Some(n) if *n > 0 => tag.set_disk(*n),
            _ => tag.remove_disk(),
        }
    }
    if let Some(ref disc_count) = patch.disc_count {
        match disc_count {
            Some(n) if *n > 0 => tag.set_disk_total(*n),
            _ => tag.remove_disk_total(),
        }
    }
    if let Some(ref grouping) = patch.grouping {
        set_optional_text(tag, ItemKey::ContentGroup, grouping.clone());
    }
    if let Some(ref comment) = patch.comment {
        match comment {
            Some(c) if !c.is_empty() => tag.set_comment(c.clone()),
            _ => tag.remove_comment(),
        }
    }
    if let Some(ref composers) = patch.composers {
        set_multi_text(tag, ItemKey::Composer, composers);
    }
    if let Some(ref conductor) = patch.conductor {
        set_optional_text(tag, ItemKey::Conductor, conductor.clone());
    }
    if let Some(ref bpm) = patch.beats_per_minute {
        tag.remove_key(ItemKey::Bpm);
        match bpm {
            Some(v) if *v > 0 => {
                tag.insert_text(ItemKey::IntegerBpm, v.to_string());
            }
            _ => {
                tag.remove_key(ItemKey::IntegerBpm);
            }
        }
    }
    if let Some(ref lyrics) = patch.lyrics {
        tag.remove_key(ItemKey::Lyrics);
        set_optional_text(tag, ItemKey::UnsyncLyrics, lyrics.clone());
    }
    if let Some(rating) = patch.rating {
        write_rating(tag, rating);
    }

    // Picture update (either direct byte slice override or base64 in patch JSON)
    let resolved_picture: Option<Option<Vec<u8>>> = if let Some(ov) = picture_override {
        Some(ov.map(|b| b.to_vec()))
    } else if let Some(ref b64_opt) = patch.picture_base64 {
        match b64_opt {
            None => Some(None),
            Some(b64) => {
                use base64::Engine;
                let decoded = base64::engine::general_purpose::STANDARD
                    .decode(b64)
                    .map_err(|e| format!("Invalid picture base64: {e}"))?;
                Some(Some(decoded))
            }
        }
    } else {
        None
    };

    if let Some(pic_change) = resolved_picture {
        tag.remove_picture_type(PictureType::CoverFront);
        if let Some(bytes) = pic_change {
            if !bytes.is_empty() {
                let mime = guess_picture_mime(&bytes);
                let picture = Picture::unchecked(bytes)
                    .pic_type(PictureType::CoverFront)
                    .mime_type(mime)
                    .build();
                tag.push_picture(picture);
            }
        }
    }

    tag.save_to_path(path, WriteOptions::default())
        .map_err(|e| format!("Failed to save metadata to '{file_path}': {e}"))?;

    Ok(())
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use std::io::Write;
    use tempfile::tempdir;

    /// Generates a valid minimal 1-second 44.1kHz stereo 16-bit PCM WAV file on disk.
    pub(crate) fn write_test_wav(path: &Path, freq_hz: f32, duration_sec: f32) {
        let sample_rate: u32 = 44100;
        let channels: u16 = 2;
        let bits_per_sample: u16 = 16;
        let num_frames = (sample_rate as f32 * duration_sec) as u32;
        let data_bytes = num_frames * (channels as u32) * (bits_per_sample as u32 / 8);
        let riff_size = 36 + data_bytes;

        let mut f = std::fs::File::create(path).unwrap();
        f.write_all(b"RIFF").unwrap();
        f.write_all(&riff_size.to_le_bytes()).unwrap();
        f.write_all(b"WAVE").unwrap();
        f.write_all(b"fmt ").unwrap();
        f.write_all(&16u32.to_le_bytes()).unwrap();
        f.write_all(&1u16.to_le_bytes()).unwrap(); // PCM
        f.write_all(&channels.to_le_bytes()).unwrap();
        f.write_all(&sample_rate.to_le_bytes()).unwrap();
        let byte_rate = sample_rate * channels as u32 * (bits_per_sample as u32 / 8);
        f.write_all(&byte_rate.to_le_bytes()).unwrap();
        let block_align = channels * (bits_per_sample / 8);
        f.write_all(&block_align.to_le_bytes()).unwrap();
        f.write_all(&bits_per_sample.to_le_bytes()).unwrap();
        f.write_all(b"data").unwrap();
        f.write_all(&data_bytes.to_le_bytes()).unwrap();

        for i in 0..num_frames {
            let t = i as f32 / sample_rate as f32;
            let s = (2.0 * std::f32::consts::PI * freq_hz * t).sin();
            let pcm = (s * 16000.0) as i16;
            f.write_all(&pcm.to_le_bytes()).unwrap();
            f.write_all(&pcm.to_le_bytes()).unwrap();
        }
    }

    #[test]
    fn metadata_roundtrip_read_write_on_wav_fixture() {
        let dir = tempdir().unwrap();
        let wav_path = dir.path().join("test_track.wav");
        write_test_wav(&wav_path, 440.0, 1.0);
        let path_str = wav_path.to_str().unwrap();

        // Create a tiny 4x4 PNG for embedded artwork test
        let img = image::RgbImage::from_pixel(4, 4, image::Rgb([220, 40, 80]));
        let mut png_bytes = Vec::new();
        image::DynamicImage::ImageRgb8(img)
            .write_to(&mut std::io::Cursor::new(&mut png_bytes), image::ImageFormat::Png)
            .unwrap();

        let patch = TrackMetadataPatch {
            title: Some(Some("Midnight City".to_string())),
            artists: Some(vec!["M83".to_string()]),
            album: Some(Some("Hurry Up, We're Dreaming".to_string())),
            album_artists: Some(vec!["M83".to_string()]),
            genres: Some(vec!["Synthpop".to_string()]),
            year: Some(Some(2011)),
            track_number: Some(Some(2)),
            track_count: Some(Some(11)),
            disc_number: Some(Some(1)),
            disc_count: Some(Some(2)),
            beats_per_minute: Some(Some(105)),
            lyrics: Some(Some("Waiting in a car...".to_string())),
            rating: Some(8), // 4 stars (POPM)
            ..Default::default()
        };

        write_metadata(path_str, &patch, Some(Some(&png_bytes))).unwrap();

        let meta = read_metadata(path_str, false).unwrap();
        assert_eq!(meta.title, "Midnight City");
        assert_eq!(meta.artists, vec!["M83"]);
        assert_eq!(meta.album, "Hurry Up, We're Dreaming");
        assert_eq!(meta.year, 2011);
        assert_eq!(meta.track_number, 2);
        assert_eq!(meta.track_count, 11);
        assert_eq!(meta.disc_number, 1);
        assert_eq!(meta.disc_count, 2);
        assert_eq!(meta.beats_per_minute, 105);
        assert_eq!(meta.lyrics, "Waiting in a car...");
        assert_eq!(meta.rating, 8);
        assert_eq!(meta.sample_rate, 44100);
        assert!(meta.duration_in_milliseconds >= 950 && meta.duration_in_milliseconds <= 1050);
        assert!(meta.picture_base64.is_some());

        let extracted_pic = read_embedded_picture(path_str).unwrap().unwrap();
        assert_eq!(extracted_pic, png_bytes);
    }

    #[test]
    fn rating_conversion_matches_dyad_table() {
        assert_eq!(popm_to_dyad_rating(0), 0);
        assert_eq!(popm_to_dyad_rating(1), 1);
        assert_eq!(popm_to_dyad_rating(64), 4);
        assert_eq!(popm_to_dyad_rating(128), 6);
        assert_eq!(popm_to_dyad_rating(196), 8);
        assert_eq!(popm_to_dyad_rating(255), 10);
        for r in 0..=10 {
            assert_eq!(popm_to_dyad_rating(dyad_rating_to_popm(r)), r);
        }
    }
}
