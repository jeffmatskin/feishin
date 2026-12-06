import { persist } from 'zustand/middleware';
import { createWithEqualityFn } from 'zustand/traditional';

export interface SpectralSettingsActions {
    setSpectralSettings: (settings: SpectralSettingsState) => void;
}

export interface SpectralSettingsSlice extends SpectralSettingsState {
    actions: SpectralSettingsActions;
}

export interface SpectralSettingsState {
    password: string;
    serverUrl: string;
    username: string;
}

export const useSpectralSettingsStore = createWithEqualityFn<SpectralSettingsSlice>()(
    persist(
        (set) => ({
            actions: {
                setSpectralSettings: (settings) => set(settings),
            },
            password: '',
            serverUrl: 'https://music.jeffvpn.de/review',
            username: '',
        }),
        {
            name: 'store_spectral_settings',
            partialize: (state) => ({
                password: state.password,
                serverUrl: state.serverUrl,
                username: state.username,
            }),
            version: 1,
        },
    ),
);

export const useSpectralSettings = (): SpectralSettingsState =>
    useSpectralSettingsStore((state) => ({
        password: state.password,
        serverUrl: state.serverUrl,
        username: state.username,
    }));

export const useSpectralSettingsActions = () => useSpectralSettingsStore((state) => state.actions);
