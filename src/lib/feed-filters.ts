import type { FeedFilter } from '../types/models';

export const FEED_FILTERS: { value: FeedFilter; tabLabel: string; sidebarLabel: string; icon: string }[] = [
  { value: 'all', tabLabel: 'For you', sidebarLabel: 'Home feed', icon: 'home' },
  { value: 'following', tabLabel: 'Following', sidebarLabel: 'Following', icon: 'group' },
  { value: 'photo', tabLabel: 'Photos', sidebarLabel: 'Photos', icon: 'photo_library' },
  { value: 'thought', tabLabel: 'Thoughts', sidebarLabel: 'Thoughts', icon: 'chat_bubble_outline' },
  { value: 'reel', tabLabel: 'Reels', sidebarLabel: 'Reels', icon: 'movie' },
  { value: 'song', tabLabel: 'Songs', sidebarLabel: 'Songs', icon: 'music_note' },
];

export function parseFeedFilter(value: string | null): FeedFilter {
  return FEED_FILTERS.some((item) => item.value === value) ? (value as FeedFilter) : 'all';
}
