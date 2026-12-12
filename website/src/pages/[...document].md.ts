import { documents, recognition, release, repository, type SiteDocument } from '../content'

export function getStaticPaths() {
  return documents.map((doc) => ({
    params: { document: `${doc.lang === 'zh' ? 'zh/' : ''}${doc.path}` },
    props: { doc },
  }))
}

export function GET({ props: { doc } }: { props: { doc: SiteDocument } }) {
  const { models, versionNote } = recognition(doc.lang)
  const zh = doc.lang === 'zh'
  const body = [
    `# ${doc.title}`,
    `> ${doc.description}`,
    ...doc.sections.flatMap(([id, title, text]) => {
      const section = [`## ${title}`, text]
      if (id === 'models') {
        section.push(
          models
            .map((m) => `- **${m.title}** (${m.model}, ${m.size}) — ${m.description}`)
            .join('\n'),
          versionNote,
        )
      }
      return section
    }),
    zh ? '## 相关链接' : '## Links',
    `- [${zh ? '下载' : 'Releases'}](${release})\n- [${zh ? '源代码' : 'Source'}](${repository})\n- [GitHub Issues](${repository}/issues)`,
  ].join('\n\n')
  return new Response(body + '\n', { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } })
}
