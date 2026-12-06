// Fork tweak: drop the SpotiFLAC GitHub link that some files carry in their comment tag.
const BLOCKED = /https?:\/\/github\.com\/afkarxyz\/SpotiFLAC\S*/gi;

export const stripBlockedLinks = (text: null | string | undefined): null | string => {
    if (!text) return null;
    const cleaned = text.replace(BLOCKED, '').trim();
    return cleaned || null;
};
