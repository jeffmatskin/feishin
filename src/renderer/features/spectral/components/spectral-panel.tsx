import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './spectral-panel.module.css';

import { EmptyState } from '/@/renderer/features/shared/components/empty-state';
import {
    getRibbonImage,
    getSpectrogramImage,
    getTrackDetail,
    isSpectralConfigured,
    lookupTrackId,
} from '/@/renderer/features/spectral/api/spectral-client';
import { SpectralDecompSection } from '/@/renderer/features/spectral/components/spectral-decomp';
import {
    useSpectralSettings,
    useSpectralSettingsActions,
} from '/@/renderer/features/spectral/store/spectral-settings.store';
import { usePlayerSong } from '/@/renderer/store';
import { Badge } from '/@/shared/components/badge/badge';
import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { PasswordInput } from '/@/shared/components/password-input/password-input';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { Stack } from '/@/shared/components/stack/stack';
import { TextInput } from '/@/shared/components/text-input/text-input';
import { TextTitle } from '/@/shared/components/text-title/text-title';
import { Text } from '/@/shared/components/text/text';

export const SpectralSettingsForm = () => {
    const { t } = useTranslation();
    const settings = useSpectralSettings();
    const { setSpectralSettings } = useSpectralSettingsActions();
    const [form, setForm] = useState(settings);

    return (
        <Stack gap="sm" maw="24rem" p="1rem">
            <Text isMuted>{t('spectral.notConfigured')}</Text>
            <TextInput
                label={t('spectral.serverUrl')}
                onChange={(e) => setForm({ ...form, serverUrl: e.currentTarget.value })}
                value={form.serverUrl}
            />
            <TextInput
                label={t('spectral.username')}
                onChange={(e) => setForm({ ...form, username: e.currentTarget.value })}
                value={form.username}
            />
            <PasswordInput
                label={t('spectral.password')}
                onChange={(e) => setForm({ ...form, password: e.currentTarget.value })}
                value={form.password}
            />
            <Button onClick={() => setSpectralSettings(form)} variant="filled">
                {t('spectral.save')}
            </Button>
        </Stack>
    );
};

const SpectralTags = ({ tags }: { tags: Record<string, { name: string }[]> }) => {
    const facets = Object.entries(tags).filter(([, list]) => list.length > 0);

    if (facets.length === 0) {
        return null;
    }

    return (
        <Stack gap="xs">
            {facets.map(([facet, list]) => (
                <Group gap="xs" key={facet} wrap="wrap">
                    <Text isMuted size="sm">
                        {facet}
                    </Text>
                    {list.map((tag) => (
                        <Badge key={tag.name} variant="outline">
                            {tag.name}
                        </Badge>
                    ))}
                </Group>
            ))}
        </Stack>
    );
};

const SpectralImage = ({
    load,
    queryKey,
}: {
    load: () => Promise<string>;
    queryKey: unknown[];
}) => {
    const { data, isLoading } = useQuery({ queryFn: load, queryKey, staleTime: Infinity });

    if (isLoading) return <Spinner container />;
    if (!data) return null;
    return <img alt="" className={styles.image} src={data} />;
};

const SpectralContent = ({ trackId }: { trackId: number }) => {
    const { t } = useTranslation();
    const settings = useSpectralSettings();

    const { data: track, isLoading } = useQuery({
        queryFn: () => getTrackDetail(settings, trackId),
        queryKey: ['spectral', 'track', settings.serverUrl, trackId],
    });

    if (isLoading) {
        return <Spinner container />;
    }

    if (!track) {
        return <EmptyState icon="error" title={t('spectral.loadError')} />;
    }

    return (
        <Stack gap="md" p="1rem">
            <Stack gap={4}>
                <TextTitle order={4}>{track.title}</TextTitle>
                <Text isMuted size="sm">
                    {[
                        track.features.key &&
                            `${track.features.key} ${track.features.mode ?? ''}`.trim(),
                        track.features.tempo && `${Math.round(track.features.tempo)} BPM`,
                    ]
                        .filter(Boolean)
                        .join(' · ')}
                </Text>
            </Stack>
            <SpectralTags tags={track.tags} />
            <SpectralDecompSection trackId={trackId} />
            <Stack gap="xs">
                <Text size="sm">{t('spectral.ribbon')}</Text>
                <SpectralImage
                    load={() => getRibbonImage(settings, trackId)}
                    queryKey={['spectral', 'ribbon', settings.serverUrl, trackId]}
                />
            </Stack>
            <Stack gap="xs">
                <Text size="sm">{t('spectral.spectrogram')}</Text>
                <SpectralImage
                    load={() => getSpectrogramImage(settings, trackId)}
                    queryKey={['spectral', 'spectrogram', settings.serverUrl, trackId]}
                />
            </Stack>
        </Stack>
    );
};

const SpectralLookup = ({ path }: { path: string }) => {
    const { t } = useTranslation();
    const settings = useSpectralSettings();

    const { data: trackId, isLoading } = useQuery({
        queryFn: () => lookupTrackId(settings, path),
        queryKey: ['spectral', 'lookup', settings.serverUrl, path],
    });

    if (isLoading) {
        return <Spinner container />;
    }

    if (!trackId) {
        return <EmptyState icon="circleSlash" title={t('spectral.notFound')} />;
    }

    return <SpectralContent trackId={trackId} />;
};

export const SpectralPanel = () => {
    const { t } = useTranslation();
    const currentSong = usePlayerSong();
    const settings = useSpectralSettings();

    if (!isSpectralConfigured(settings)) {
        return <SpectralSettingsForm />;
    }

    if (!currentSong?.path) {
        return <EmptyState icon="circleSlash" title={t('spectral.noPath')} />;
    }

    return <SpectralLookup key={currentSong.path} path={currentSong.path} />;
};
