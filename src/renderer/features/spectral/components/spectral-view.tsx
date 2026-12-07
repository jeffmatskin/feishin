import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './spectral-view.module.css';

import { usePlayer } from '/@/renderer/features/player/context/player-context';
import {
    getDecomp,
    getRibbonData,
    getSpectrogramFullImage,
    isSpectralConfigured,
    lookupTrackId,
} from '/@/renderer/features/spectral/api/spectral-client';
import {
    BAND_COLOURS,
    ChromaStrip,
    LineChart,
} from '/@/renderer/features/spectral/components/spectral-decomp';
import { SpectralSettingsForm } from '/@/renderer/features/spectral/components/spectral-panel';
import { useSpectralSettings } from '/@/renderer/features/spectral/store/spectral-settings.store';
import {
    SPECTRAL_LAYERS,
    SPECTRAL_ZOOMS,
    SpectralLayer,
    useSpectralViewActions,
    useSpectralViewStore,
} from '/@/renderer/features/spectral/store/spectral-view.store';
import { usePlayerSong, usePlayerStatus, usePlayerTimestamp } from '/@/renderer/store';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { Text } from '/@/shared/components/text/text';
import { PlayerStatus } from '/@/shared/types/types';

const FOLLOW_PAUSE_MS = 4000;
const PLAYHEAD_VIEW_FRACTION = 0.35;
const SEEK_THROTTLE_MS = 300;
const EDGE_ZONE = 0.12;
const EDGE_SPEED_PX = 14;
const SEEK_HOLD_MS = 900;
const BAND_BEFORE_S = 0.6;
const BAND_AFTER_S = 1.1;
const SNAP_S = 2;

const LAYER_LABEL: Record<SpectralLayer, string> = {
    bands: 'Bands',
    chroma: 'Pitch colour',
    harmonic: 'Harm / perc',
    ribbon: 'Ribbon',
    spectrogram: 'Spectrogram',
};

const Layer = ({ children, label }: { children: React.ReactNode; label: string }) => (
    <div className={styles.layer}>
        <span className={styles.layerLabel}>{label}</span>
        {children}
    </div>
);

const ImageLayer = ({ load, queryKey }: { load: () => Promise<string>; queryKey: unknown[] }) => {
    const { data, isLoading } = useQuery({ queryFn: load, queryKey, staleTime: Infinity });
    if (isLoading) return <Spinner container />;
    if (!data) return null;
    return <img alt="" className={styles.imageFill} src={data} />;
};

// One colour per second, drawn 1 px tall and stretched by CSS so it stays crisp at any zoom.
const RibbonRow = ({ n, rgb }: { n: number; rgb: string }) => {
    const ref = useRef<HTMLCanvasElement>(null);

    useEffect(() => {
        const canvas = ref.current;
        const ctx = canvas?.getContext('2d');
        if (!canvas || !ctx) return;
        const bin = atob(rgb);
        const img = ctx.createImageData(n, 1);
        for (let i = 0; i < n; i++) {
            img.data[i * 4] = bin.charCodeAt(i * 3);
            img.data[i * 4 + 1] = bin.charCodeAt(i * 3 + 1);
            img.data[i * 4 + 2] = bin.charCodeAt(i * 3 + 2);
            img.data[i * 4 + 3] = 255;
        }
        ctx.putImageData(img, 0, 0);
    }, [n, rgb]);

    return <canvas className={styles.ribbonCanvas} height={1} ref={ref} width={n} />;
};

const RibbonLayer = ({ trackId }: { trackId: number }) => {
    const settings = useSpectralSettings();
    const { data, isLoading } = useQuery({
        queryFn: () => getRibbonData(settings, trackId),
        queryKey: ['spectral', 'ribbon-data', settings.serverUrl, trackId],
        staleTime: Infinity,
    });

    if (isLoading) return <Spinner container />;
    if (!data) return null;

    return (
        <div className={styles.ribbonRows}>
            {data.rows.map((row, i) => (
                <div
                    className={styles.ribbonRow}
                    key={row.label}
                    style={i === 14 ? { marginTop: '0.4rem' } : undefined}
                >
                    <span className={styles.ribbonLabel}>{row.label}</span>
                    <RibbonRow n={data.n} rgb={row.rgb} />
                </div>
            ))}
        </div>
    );
};

const SpectralViewBody = ({ path }: { path: string }) => {
    const { t } = useTranslation();
    const settings = useSpectralSettings();
    const song = usePlayerSong();
    const timestamp = usePlayerTimestamp();
    const layers = useSpectralViewStore((s) => s.layers);
    const zoom = useSpectralViewStore((s) => s.zoom);
    const { setZoom, toggleLayer } = useSpectralViewActions();
    const scroller = useRef<HTMLDivElement>(null);
    const lastInteract = useRef(0);
    const playheadRef = useRef<HTMLDivElement>(null);
    const status = usePlayerStatus();
    const playing = status === PlayerStatus.PLAYING;
    const { mediaSeekToTimestamp } = usePlayer();
    // The store only holds whole seconds, so run a free clock and clamp it to the reported second.
    const clock = useRef({ disp: 0, holdUntil: 0, last: 0, reported: 0 });
    const drag = useRef({ active: false, clientX: 0, lastSeek: 0 });

    const { data: trackId, isLoading } = useQuery({
        queryFn: () => lookupTrackId(settings, path),
        queryKey: ['spectral', 'lookup', settings.serverUrl, path],
    });

    const { data: decomp } = useQuery({
        enabled: Boolean(trackId),
        queryFn: () => getDecomp(settings, trackId as number),
        queryKey: ['spectral', 'decomp', settings.serverUrl, trackId],
        staleTime: Infinity,
    });

    const duration = song?.duration
        ? song.duration / 1000
        : decomp
          ? decomp.n_frames * decomp.hop_sec
          : 0;

    useEffect(() => {
        clock.current.reported = timestamp;
    }, [timestamp]);

    // Per-frame loop: the player only reports its position every ~0.5 s, so interpolate between
    // reports for a smooth playhead, and drive follow-scrolling from the same value.
    useEffect(() => {
        let raf = 0;
        const timeAtPointer = (el: HTMLDivElement) => {
            const rect = el.getBoundingClientRect();
            const x = drag.current.clientX - rect.left + el.scrollLeft;
            return Math.min(1, Math.max(0, x / el.scrollWidth)) * duration;
        };
        const tick = () => {
            const el = scroller.current;
            const head = playheadRef.current;
            if (el && head && duration > 0) {
                const now = performance.now();
                let seconds: number;
                if (drag.current.active) {
                    const rect = el.getBoundingClientRect();
                    const rel = (drag.current.clientX - rect.left) / rect.width;
                    if (rel < EDGE_ZONE) el.scrollLeft -= EDGE_SPEED_PX;
                    else if (rel > 1 - EDGE_ZONE) el.scrollLeft += EDGE_SPEED_PX;
                    seconds = timeAtPointer(el);
                    clock.current.disp = seconds;
                    clock.current.holdUntil = now + SEEK_HOLD_MS;
                    if (now - drag.current.lastSeek > SEEK_THROTTLE_MS) {
                        drag.current.lastSeek = now;
                        mediaSeekToTimestamp(seconds);
                    }
                } else {
                    const c = clock.current;
                    const dt = c.last ? Math.min(0.25, (now - c.last) / 1000) : 0;
                    if (playing) c.disp += dt;
                    if (now >= c.holdUntil) {
                        if (!playing || Math.abs(c.disp - c.reported) > SNAP_S) {
                            c.disp = c.reported;
                        } else {
                            c.disp = Math.min(
                                c.reported + BAND_AFTER_S,
                                Math.max(c.reported - BAND_BEFORE_S, c.disp),
                            );
                        }
                    }
                    seconds = c.disp;
                }
                clock.current.last = now;
                const frac = Math.min(1, Math.max(0, seconds / duration));
                let headX = frac * el.scrollWidth;
                if (
                    !drag.current.active &&
                    zoom > 1 &&
                    Date.now() - lastInteract.current >= FOLLOW_PAUSE_MS
                ) {
                    const wanted = headX - el.clientWidth * PLAYHEAD_VIEW_FRACTION;
                    el.scrollLeft = wanted;
                    // Pin the line to a fixed screen spot while the content scrolls underneath.
                    if (Math.abs(el.scrollLeft - wanted) < 1.5) {
                        headX = el.scrollLeft + el.clientWidth * PLAYHEAD_VIEW_FRACTION;
                    }
                }
                head.style.left = `${headX}px`;
            }
            raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, [duration, mediaSeekToTimestamp, playing, zoom]);

    const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { active: true, clientX: e.clientX, lastSeek: 0 };
    };
    const moveDrag = (e: React.PointerEvent<HTMLDivElement>) => {
        if (drag.current.active) drag.current.clientX = e.clientX;
    };
    const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
        const el = scroller.current;
        if (!drag.current.active || !el || duration <= 0) {
            drag.current.active = false;
            return;
        }
        drag.current.clientX = e.clientX;
        const rect = el.getBoundingClientRect();
        const x = e.clientX - rect.left + el.scrollLeft;
        const seconds = Math.min(1, Math.max(0, x / el.scrollWidth)) * duration;
        drag.current.active = false;
        clock.current.disp = seconds;
        clock.current.holdUntil = performance.now() + SEEK_HOLD_MS;
        lastInteract.current = 0;
        mediaSeekToTimestamp(seconds);
    };

    // Re-centre on the playhead right after a zoom change.
    useEffect(() => {
        lastInteract.current = 0;
    }, [zoom, trackId]);

    if (isLoading) return <Spinner container />;
    if (!trackId) return <Text isMuted>{t('spectral.notFound')}</Text>;

    const zoomIdx = SPECTRAL_ZOOMS.indexOf(zoom);
    const hasDecomp = Boolean(decomp && decomp.n_frames >= 2);

    return (
        <div className={styles.root}>
            <div className={styles.toolbar}>
                {SPECTRAL_LAYERS.map((layer) => (
                    <button
                        className={layers[layer] ? styles.chipOn : styles.chip}
                        key={layer}
                        onClick={() => toggleLayer(layer)}
                        type="button"
                    >
                        {LAYER_LABEL[layer]}
                    </button>
                ))}
                <span className={styles.spacer} />
                <button
                    className={styles.chip}
                    disabled={zoomIdx <= 0}
                    onClick={() => setZoom(SPECTRAL_ZOOMS[Math.max(0, zoomIdx - 1)])}
                    type="button"
                >
                    -
                </button>
                <span className={styles.zoomLabel}>{zoom}x</span>
                <button
                    className={styles.chip}
                    disabled={zoomIdx >= SPECTRAL_ZOOMS.length - 1}
                    onClick={() =>
                        setZoom(SPECTRAL_ZOOMS[Math.min(SPECTRAL_ZOOMS.length - 1, zoomIdx + 1)])
                    }
                    type="button"
                >
                    +
                </button>
            </div>
            <div
                className={styles.scroller}
                onPointerCancel={endDrag}
                onPointerDown={startDrag}
                onPointerMove={moveDrag}
                onPointerUp={endDrag}
                ref={scroller}
            >
                <div className={styles.inner} style={{ width: `${zoom * 100}%` }}>
                    {(layers.chroma || layers.bands || layers.harmonic) && !hasDecomp && (
                        <Text className={styles.pending} isMuted size="sm">
                            {t('spectral.decompPending')}
                        </Text>
                    )}
                    {hasDecomp && decomp && layers.chroma && (
                        <Layer label={LAYER_LABEL.chroma}>
                            <ChromaStrip decomp={decomp} />
                        </Layer>
                    )}
                    {hasDecomp && decomp && layers.bands && (
                        <Layer label={LAYER_LABEL.bands}>
                            <LineChart colours={BAND_COLOURS} series={decomp.bands_db} />
                        </Layer>
                    )}
                    {hasDecomp && decomp && layers.harmonic && (
                        <Layer label={LAYER_LABEL.harmonic}>
                            <LineChart
                                colours={['#3f7fd9', '#d9801f']}
                                series={[decomp.harmonic_db, decomp.percussive_db]}
                            />
                        </Layer>
                    )}
                    {layers.spectrogram && (
                        <Layer label={LAYER_LABEL.spectrogram}>
                            <ImageLayer
                                load={() => getSpectrogramFullImage(settings, trackId)}
                                queryKey={[
                                    'spectral',
                                    'spectrogram-full',
                                    settings.serverUrl,
                                    trackId,
                                ]}
                            />
                        </Layer>
                    )}
                    {layers.ribbon && (
                        <Layer label={LAYER_LABEL.ribbon}>
                            <RibbonLayer trackId={trackId} />
                        </Layer>
                    )}
                    <div className={styles.playhead} ref={playheadRef} />
                </div>
            </div>
        </div>
    );
};

export const SpectralView = () => {
    const { t } = useTranslation();
    const settings = useSpectralSettings();
    const song = usePlayerSong();

    if (!isSpectralConfigured(settings)) return <SpectralSettingsForm />;
    if (!song?.path) return <Text isMuted>{t('spectral.noPath')}</Text>;

    return <SpectralViewBody key={song.path} path={song.path} />;
};
