export function getPageTitle(page) {
  const markdown = String(page.markdown ?? '');
  const comment = /<comment[^>]*>(.*?)<\/comment>/is.exec(markdown);
  const raw = comment
    ? comment[1]
    : markdown.replace(/<\/?page[^>]*>/g, '');
  const title = raw.replace(/\s+/g, ' ').trim();

  return title || '(untitled)';
}

export function asPage(data) {
  if (data && data.type === 'page') return data;
  if (Array.isArray(data)) {
    return data.find((item) => item && item.type === 'page') ?? null;
  }
  return null;
}

export function walkPages(root) {
  const pages = [];

  function visit(page, trail) {
    if (!page || page.type !== 'page') return;

    const title = getPageTitle(page);
    const path = [...trail, title];
    pages.push({ page, title, path });

    const children = Array.isArray(page.content) ? page.content : [];
    for (const child of children) {
      if (child && child.type === 'page') {
        visit(child, path);
      }
    }
  }

  visit(root, []);
  return pages;
}
