import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import styles from './spectral-decomp.module.css';

import { getDecomp, SpectralDecomp } from '/@/renderer/features/spectral/api/spectral-client';
import { useSpectralSettings } from '/@/renderer/features/spectral/store/spectral-settings.store';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { Stack } from '/@/shared/components/stack/stack';
import { Text } from '/@/shared/components/text/text';

// Scriabin-derived pitch class colours (major-key colours from key_colour_map.py), C first.
const PITCH_COLOURS = [
    '#e0322b', // C red
    '#8a3ad6', // C# violet
    '#f2d22e', // D yellow
    '#7f95ad', // D# steel
    '#a9d4f2', // E pale blue
    '#9c1c1c', // F dark red
    '#2f7bff', // F# bright blue
    '#f28a1e', // G orange
    '#b04fc9', // G# purple
    '#3fb950', // A green
    '#7f95ad', // A# steel
    '#a9d4f2', // B pale blue
];

export const BAND_COLOURS = [
    '#7a1f1f',
    '#b3401f',
    '#d9801f',
    '#d9c21f',
    '#7fc24a',
    '#3fb0a0',
    '#3f7fd9',
    '#8f5fd9',
];

const W = 300;
const H = 80;

const toPath = (values: number[], min: number, max: number) => {
    const n = values.length;
    if (n < 2) return '';
    const span = max - min || 1;
    return values
        .map((v, i) => {
            const x = (i / (n - 1)) * W;
            const y = H - ((v - min) / span) * H;
            return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ');
};

export const LineChart = ({ colours, series }: { colours: string[]; series: number[][] }) => {
    const flat = series.flat();
    const max = Math.max(...flat);
    const min = Math.max(Math.min(...flat), max - 80);

    return (
        <svg className={styles.chart} preserveAspectRatio="none" viewBox={`0 0 ${W} ${H}`}>
            {series.map((values, i) => (
                <path
                    d={toPath(values, min, max)}
                    fill="none"
                    key={i}
                    stroke={colours[i % colours.length]}
                    strokeWidth={1.5}
                    vectorEffect="non-scaling-stroke"
                />
            ))}
        </svg>
    );
};

export const ChromaStrip = ({ decomp }: { decomp: SpectralDecomp }) => {
    const n = decomp.n_frames;
    const w = W / n;

    return (
        <svg className={styles.strip} preserveAspectRatio="none" viewBox={`0 0 ${W} 20`}>
            {decomp.dominant_pc.map((pc, i) => {
                const strength = decomp.chroma[pc]?.[i] ?? 1;
                return (
                    <rect
                        fill={PITCH_COLOURS[pc % 12]}
                        height={20}
                        key={i}
                        opacity={0.35 + 0.65 * Math.min(1, strength)}
                        width={w + 0.5}
                        x={i * w}
                        y={0}
                    />
                );
            })}
        </svg>
    );
};

export const SpectralDecompSection = ({ trackId }: { trackId: number }) => {
    const { t } = useTranslation();
    const settings = useSpectralSettings();

    const { data, isLoading } = useQuery({
        queryFn: () => getDecomp(settings, trackId),
        queryKey: ['spectral', 'decomp', settings.serverUrl, trackId],
        staleTime: Infinity,
    });

    if (isLoading) return <Spinner container />;

    if (!data || data.n_frames < 2) {
        return (
            <Text isMuted size="sm">
                {t('spectral.decompPending')}
            </Text>
        );
    }

    return (
        <Stack gap="md">
            <Stack gap="xs">
                <Text size="sm">{t('spectral.decompChroma')}</Text>
                <ChromaStrip decomp={data} />
            </Stack>
            <Stack gap="xs">
                <Text size="sm">{t('spectral.decompBands')}</Text>
                <LineChart colours={BAND_COLOURS} series={data.bands_db} />
                <div className={styles.legend}>
                    {data.band_labels.map((label, i) => (
                        <span key={label} style={{ color: BAND_COLOURS[i] }}>
                            {label}
                        </span>
                    ))}
                </div>
            </Stack>
            <Stack gap="xs">
                <Text size="sm">{t('spectral.decompHarmPerc')}</Text>
                <LineChart
                    colours={['#3f7fd9', '#d9801f']}
                    series={[data.harmonic_db, data.percussive_db]}
                />
                <div className={styles.legend}>
                    <span style={{ color: '#3f7fd9' }}>{t('spectral.decompHarmonic')}</span>
                    <span style={{ color: '#d9801f' }}>{t('spectral.decompPercussive')}</span>
                </div>
            </Stack>
        </Stack>
    );
};
