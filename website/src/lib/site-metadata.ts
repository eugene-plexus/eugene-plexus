import release from '../data/alpha-release.json';

export const projectDescription = 'Eugene Plexus is an open-source, self-hosted control plane for running LLMs locally.';

export function markdownPath(path: string): string {
    return `${path.replace(/\/$/, '')}/index.md`;
}

export function structuredData(site: URL, canonical: URL, title: string, description: string) {
    const websiteId = new URL('/#website', site).href;
    const projectId = new URL('/#project', site).href;
    return {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'WebSite',
                '@id': websiteId,
                name: 'Eugene Plexus',
                url: site.href,
                inLanguage: 'en',
                about: { '@id': projectId },
            },
            {
                '@type': 'SoftwareSourceCode',
                '@id': projectId,
                name: 'Eugene Plexus',
                url: site.href,
                description: projectDescription,
                version: release.version,
                creativeWorkStatus: `${release.version}: early software, with known limits.`,
                license: 'https://github.com/eugene-plexus/eugene-plexus/blob/main/LICENSE',
                codeRepository: 'https://github.com/eugene-plexus/eugene-plexus',
            },
            {
                '@type': 'WebPage',
                '@id': canonical.href,
                url: canonical.href,
                name: title,
                description,
                inLanguage: 'en',
                isPartOf: { '@id': websiteId },
                about: { '@id': projectId },
            },
        ],
    };
}
