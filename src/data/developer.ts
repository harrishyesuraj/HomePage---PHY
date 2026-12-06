export type DeveloperLinkId = 'linkedin' | 'github';

export interface DeveloperLink {
  readonly id: DeveloperLinkId;
  readonly label: string;
  readonly url: string;
}

export interface DeveloperProfile {
  readonly name: string;
  readonly initials: string;
  readonly title: string;
  readonly bio: string;
  readonly photo: {
    readonly src: string;
    readonly src128: string;
    readonly width: number;
    readonly height: number;
    readonly alt: string;
  };
  readonly links: readonly DeveloperLink[];
}

export const ALLOWED_DEVELOPER_URLS = new Set<string>([
  'https://www.linkedin.com/in/harrish-yesuraj-p/',
  'https://github.com/harrishyesuraj',
]);

export function isAllowedDeveloperUrl(rawUrl: string): boolean {
  if (typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    return ALLOWED_DEVELOPER_URLS.has(rawUrl);
  } catch {
    return false;
  }
}

const DEVELOPER_NAME = 'HARRISH YESURAJ P';

export const DEVELOPER_PROFILE: DeveloperProfile = {
  name: DEVELOPER_NAME,
  initials: 'HY',
  title: 'Student developer',
  bio: '"All of us do not have equal talent. But, all of us have an equal opportunity to develop our talents." — Dr. A.P.J. Abdul Kalam',
  photo: {
    src: '/developer/profile.webp',
    src128: '/developer/profile-128.webp',
    width: 96,
    height: 96,
    alt: `${DEVELOPER_NAME}, developer of this dashboard`,
  },
  links: [
    {
      id: 'linkedin',
      label: 'LinkedIn',
      url: 'https://www.linkedin.com/in/harrish-yesuraj-p/',
    },
    {
      id: 'github',
      label: 'GitHub',
      url: 'https://github.com/harrishyesuraj',
    },
  ].filter((link): link is DeveloperLink => isAllowedDeveloperUrl(link.url)),
};
