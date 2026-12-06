// Which files are sound or video the listening can read (perception audio). By extension only: FFmpeg itself tells a
// file that is not what its name says (it fails, and the report says so).
import { extname } from 'node:path';

export const MEDIA_EXTENSIONS: ReadonlySet<string> = new Set(['.wav', '.mp3', '.flac', '.ogg', '.opus', '.m4a', '.aac', '.wma', '.mp4', '.mkv', '.webm', '.mov', '.avi']);

export const isMediaName = (name: string): boolean => MEDIA_EXTENSIONS.has(extname(name).toLowerCase());

/** The media files that carry pictures (the others are sound only). */
export const VIDEO_EXTENSIONS: ReadonlySet<string> = new Set(['.mp4', '.mkv', '.webm', '.mov', '.avi']);

export const isVideoName = (name: string): boolean => VIDEO_EXTENSIONS.has(extname(name).toLowerCase());
