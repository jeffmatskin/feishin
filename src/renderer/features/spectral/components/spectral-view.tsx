import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './spectral-view.module.css';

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
import { usePlayerSong, usePlayerTimestamp } from '/@/renderer/store';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { Text } from '/@/shared/components/text/text';

const FOLLOW_PAUSE_MS = 4000;
const PLAYHEAD_VIEW_FRACTION = 0.35;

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
    const fraction = duration > 0 ? Math.min(1, timestamp / duration) : 0;

    useEffect(() => {
        const el = scroller.current;
        if (!el || zoom <= 1) return;
        if (Date.now() - lastInteract.current < FOLLOW_PAUSE_MS) return;
        el.scrollTo({
            behavior: 'smooth',
            left: fraction * el.scrollWidth - el.clientWidth * PLAYHEAD_VIEW_FRACTION,
        });
    }, [fraction, zoom]);

    // Re-centre on the playhead right after a zoom change.
    useEffect(() => {
        lastInteract.current = 0;
    }, [zoom, trackId]);

    if (isLoading) return <Spinner container />;
    if (!trackId) return <Text isMuted>{t('spectral.notFound')}</Text>;

    const markInteract = () => {
        lastInteract.current = Date.now();
    };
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
                onPointerDown={markInteract}
                onTouchMove={markInteract}
                onWheel={markInteract}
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
                    <div className={styles.playhead} style={{ left: `${fraction * 100}%` }} />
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
