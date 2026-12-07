import { persist } from 'zustand/middleware';
import { createWithEqualityFn } from 'zustand/traditional';

export type SpectralLayer = 'bands' | 'chroma' | 'harmonic' | 'ribbon' | 'spectrogram';

export const SPECTRAL_LAYERS: SpectralLayer[] = [
    'chroma',
    'bands',
    'harmonic',
    'spectrogram',
    'ribbon',
];

export const SPECTRAL_ZOOMS = [1, 2, 4, 8, 16];

interface SpectralViewState {
    actions: {
        setZoom: (zoom: number) => void;
        toggleActive: () => void;
        toggleLayer: (layer: SpectralLayer) => void;
    };
    active: boolean;
    layers: Record<SpectralLayer, boolean>;
    zoom: number;
}

export const useSpectralViewStore = createWithEqualityFn<SpectralViewState>()(
    persist(
        (set) => ({
            actions: {
                setZoom: (zoom) => set({ zoom }),
                toggleActive: () => set((s) => ({ active: !s.active })),
                toggleLayer: (layer) =>
                    set((s) => ({ layers: { ...s.layers, [layer]: !s.layers[layer] } })),
            },
            active: false,
            layers: { bands: true, chroma: true, harmonic: true, ribbon: false, spectrogram: true },
            zoom: 4,
        }),
        {
            name: 'store_spectral_view',
            partialize: (s) => ({ active: s.active, layers: s.layers, zoom: s.zoom }),
            version: 1,
        },
    ),
);

export const useSpectralViewActive = () => useSpectralViewStore((s) => s.active);
export const useSpectralViewActions = () => useSpectralViewStore((s) => s.actions);
