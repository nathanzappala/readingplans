export function getDocumentItems(response) {
  if (!response || !Array.isArray(response.items)) {
    throw new Error('Unexpected GET /documents response: expected an items array.');
  }

  return response.items;
}

export function isActiveDocument(document) {
  return document.isDeleted !== true;
}

export function isItalian2027(document) {
  const title = String(document.title ?? '');

  return /2027/i.test(title)
    && /piano di lettura|lettura biblica|biblica/i.test(title)
    && !/development|sviluppo/i.test(title);
}

export function isEnglish2027(document) {
  const title = String(document.title ?? '');

  return /2027/i.test(title)
    && /bible reading plan/i.test(title)
    && !/development/i.test(title);
}

export function identifyReadingDocuments(documents) {
  const active = documents.filter(isActiveDocument);

  return {
    italian: active.filter(isItalian2027),
    english: active.filter(isEnglish2027)
  };
}
