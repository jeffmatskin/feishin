import { Capacitor, CapacitorHttp } from '@capacitor/core';

import { SpectralSettingsState } from '/@/renderer/features/spectral/store/spectral-settings.store';

export interface SpectralTag {
    confidence: null | number;
    name: string;
    source: 'auto' | 'manual';
    tag_id: number;
}

export interface SpectralTrack {
    album: null | string;
    albumartist: null | string;
    artist: null | string;
    disc_no: null | number;
    duration_sec: null | number;
    features: {
        key: null | string;
        loudness: null | number;
        mode: null | string;
        spectral_bandwidth: null | number;
        spectral_centroid: null | number;
        spectral_rolloff: null | number;
        tempo: null | number;
    };
    format: null | string;
    genre: null | string;
    id: number;
    status: string;
    tags: Record<string, SpectralTag[]>;
    title: null | string;
    track_no: null | number;
    year: null | number;
}

const authHeader = (settings: SpectralSettingsState) => ({
    Authorization: `Basic ${btoa(`${settings.username}:${settings.password}`)}`,
});

const baseUrl = (settings: SpectralSettingsState) => settings.serverUrl.replace(/\/+$/, '');

export const isSpectralConfigured = (settings: SpectralSettingsState) =>
    Boolean(settings.serverUrl && settings.username && settings.password);

// Feishin's Navidrome-normalized Song.path is `${libraryPath}/${item.path}`, and
// Jeff's Navidrome library is configured as /music (its container-internal mount
// of the same NAS share stage5 reads from). stage5's lookup endpoint wants a path
// relative to that share, so strip the library prefix before querying it.
const NAVIDROME_LIBRARY_PREFIX = '/music/';

const toLibraryRelativePath = (path: string) =>
    path.startsWith(NAVIDROME_LIBRARY_PREFIX) ? path.slice(NAVIDROME_LIBRARY_PREFIX.length) : path;

// On Android/iOS the WebView origin (http://localhost) is cross-origin to the
// stage5 server, whose nginx basic-auth gate answers the CORS preflight with
// 401 and no CORS headers, so plain fetch() can't work there. CapacitorHttp
// goes through the native HTTP stack instead and isn't subject to CORS.
const isNative = () => Capacitor.isNativePlatform();

export interface SpectralDecomp {
    band_labels: string[];
    bands_db: number[][];
    centroid_hz: number[];
    chroma: number[][];
    dominant_pc: number[];
    flatness: number[];
    harmonic_db: number[];
    hop_sec: number;
    n_frames: number;
    percussive_db: number[];
    track_id: number;
}

export async function getTrackDetail(
    settings: SpectralSettingsState,
    trackId: number,
): Promise<SpectralTrack> {
    const body = await requestJson<SpectralTrack>(
        settings,
        `${baseUrl(settings)}/api/tracks/${trackId}`,
    );
    if (!body) throw new Error('stage5 track not found');
    return body;
}

export async function lookupTrackId(
    settings: SpectralSettingsState,
    navidromePath: string,
): Promise<null | number> {
    const url = `${baseUrl(settings)}/api/v1/tracks/lookup?path=${encodeURIComponent(toLibraryRelativePath(navidromePath))}`;
    const body = await requestJson<{ id: number }>(settings, url);
    return body?.id ?? null;
}

// Chromium (and so Android WebView) blocks subresource requests whose URL has
// embedded credentials, so images are fetched with an Authorization header and
// handed to <img> as a data/object URL instead.
async function requestImage(settings: SpectralSettingsState, url: string): Promise<string> {
    if (isNative()) {
        const res = await CapacitorHttp.get({
            headers: authHeader(settings),
            responseType: 'blob',
            url,
        });
        if (res.status < 200 || res.status >= 300)
            throw new Error(`stage5 image failed: ${res.status}`);
        return `data:image/png;base64,${res.data}`;
    }

    const res = await fetch(url, { headers: authHeader(settings) });
    if (!res.ok) throw new Error(`stage5 image failed: ${res.status}`);
    return URL.createObjectURL(await res.blob());
}

async function requestJson<T>(settings: SpectralSettingsState, url: string): Promise<null | T> {
    if (isNative()) {
        const res = await CapacitorHttp.get({ headers: authHeader(settings), url });
        if (res.status === 404) return null;
        if (res.status < 200 || res.status >= 300)
            throw new Error(`stage5 request failed: ${res.status}`);
        return (typeof res.data === 'string' ? JSON.parse(res.data) : res.data) as T;
    }

    const res = await fetch(url, { headers: authHeader(settings) });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`stage5 request failed: ${res.status}`);
    return res.json();
}

export const getDecomp = (settings: SpectralSettingsState, trackId: number) =>
    requestJson<SpectralDecomp>(settings, `${baseUrl(settings)}/api/tracks/${trackId}/decomp`);

export const getRibbonImage = (settings: SpectralSettingsState, trackId: number) =>
    requestImage(settings, `${baseUrl(settings)}/api/tracks/${trackId}/ribbon`);

export const getSpectrogramImage = (settings: SpectralSettingsState, trackId: number) =>
    requestImage(settings, `${baseUrl(settings)}/api/tracks/${trackId}/spectrogram`);

export const getSpectrogramFullImage = (settings: SpectralSettingsState, trackId: number) =>
    requestImage(settings, `${baseUrl(settings)}/api/tracks/${trackId}/spectrogram/full`);

export interface SpectralRibbonData {
    n: number;
    rows: { kind: 'band' | 'combo'; label: string; rgb: string }[];
    sec_per_px: number;
    track_id: number;
}

export const getRibbonData = (settings: SpectralSettingsState, trackId: number) =>
    requestJson<SpectralRibbonData>(
        settings,
        `${baseUrl(settings)}/api/tracks/${trackId}/ribbon/data`,
    );
