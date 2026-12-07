import { memo } from 'react';

import {
    useSpectralViewActions,
    useSpectralViewActive,
} from '/@/renderer/features/spectral/store/spectral-view.store';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';

export const SpectralViewButton = memo(() => {
    const active = useSpectralViewActive();
    const { toggleActive } = useSpectralViewActions();

    return (
        <ActionIcon
            icon="sparkles"
            iconProps={{ color: active ? 'primary' : undefined, size: 'lg' }}
            onClick={toggleActive}
            size="sm"
            variant="subtle"
        />
    );
});

SpectralViewButton.displayName = 'SpectralViewButton';
