const clean = value => String(value || '').replace(/[\[\]]/g, '').trim();
const BULLHORN_CLS = clean(process.env.BULLHORN_CLS || '45');
const BULLHORN_TOKEN = clean(process.env.BULLHORN_TOKEN || 'E9O809');
const WEBFLOW_TOKEN = process.env.WEBFLOW_API_TOKEN;
const COLLECTION_ID = process.env.WEBFLOW_COLLECTION_ID || '6a9066c271b928216fccd562';

if (!WEBFLOW_TOKEN) throw new Error('Missing WEBFLOW_API_TOKEN');

const bullhornBase = `https://public-rest${BULLHORN_CLS}.bullhornstaffing.com/rest-services/${BULLHORN_TOKEN}`;
const webflowBase = 'https://api.webflow.com/v2';
const headers = { Authorization: `Bearer ${WEBFLOW_TOKEN}`, 'Content-Type': 'application/json' };

function slugify(value, id) {
  const base = String(value || 'vaga').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 220);
  return `${base || 'vaga'}-${id}`;
}
function location(job) { return [job.address?.city, job.address?.state].filter(Boolean).join(', '); }
async function getJson(url, options = {}) {
  const response = await fetch(url, options);
  const text = await response.text();
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}: ${text.slice(0, 1000)}`);
  return text ? JSON.parse(text) : {};
}
async function getBullhornJobs() {
  const fields = ['id','title','publishedCategory(id,name)','address(city,state,zip)','employmentType','dateLastPublished','publicDescription','isOpen','isPublic','publishedZip','salary','salaryUnit'].join(',');
  const jobs = [];
  let start = 0;
  const count = 500;
  let firstResponse = null;
  while (true) {
    const params = new URLSearchParams({ query: '(isOpen:1)', fields, count: String(count), sort: '-dateLastPublished', start: String(start) });
    const data = await getJson(`${bullhornBase}/search/JobOrder?${params}`);
    if (!firstResponse) firstResponse = data;
    const batch = data.data || [];
    jobs.push(...batch);
    if (batch.length < count) break;
    start += count;
  }
  console.log(JSON.stringify({ bullhornEndpoint: `public-rest${BULLHORN_CLS}.bullhornstaffing.com`, bullhornTotal: firstResponse?.total ?? null, bullhornReturned: jobs.length, firstJobId: jobs[0]?.id ?? null, firstJobTitle: jobs[0]?.title ?? null }, null, 2));
  return jobs.filter(job => job.isOpen && job.isPublic !== false);
}
async function getWebflowItems() {
  const items = [];
  let offset = 0;
  while (true) {
    const data = await getJson(`${webflowBase}/collections/${COLLECTION_ID}/items?limit=100&offset=${offset}`, { headers });
    const batch = data.items || [];
    items.push(...batch);
    if (batch.length < 100) break;
    offset += 100;
  }
  return items;
}
function fieldData(job) {
  const fields = {
    name: job.title || `Vaga ${job.id}`,
    slug: slugify(job.title, job.id),
    'bullhorn-id': job.id,
    descricao: job.publicDescription || '',
    cidade: job.address?.city || '',
    estado: job.address?.state || '',
    localizacao: location(job),
    'tipo-de-contrato': job.employmentType || '',
    categoria: job.publishedCategory?.name || '',
    'publicado-em': job.dateLastPublished ? new Date(job.dateLastPublished).toISOString() : undefined,
    salario: [job.salary, job.salaryUnit].filter(v => v !== undefined && v !== null && v !== '').join(' '),
    'url-de-candidatura': `${bullhornBase}/apply/${job.id}`
  };
  if (fields['publicado-em'] === undefined) delete fields['publicado-em'];
  return fields;
}
async function createItems(items) {
  if (!items.length) return [];
  const created = [];
  for (let i = 0; i < items.length; i += 100) {
    const chunk = items.slice(i, i + 100);
    // Webflow's /items/bulk endpoint accepts fieldData at the top level.
    // fieldData may be an array to create multiple items in one request.
    const data = await getJson(`${webflowBase}/collections/${COLLECTION_ID}/items/bulk`, {
      method: 'POST', headers,
      body: JSON.stringify({
        isArchived: false,
        isDraft: false,
        fieldData: chunk.map(fieldData)
      })
    });
    if (Array.isArray(data.items)) created.push(...data.items);
    else if (data.id) created.push(data);
  }
  return created;
}
async function updateItems(items) {
  if (!items.length) return [];
  const updated = [];
  for (let i = 0; i < items.length; i += 100) {
    const chunk = items.slice(i, i + 100);
    const data = await getJson(`${webflowBase}/collections/${COLLECTION_ID}/items`, { method: 'PATCH', headers, body: JSON.stringify({ items: chunk.map(({ id, job }) => ({ id, isArchived: false, isDraft: false, fieldData: fieldData(job) })) }) });
    if (Array.isArray(data.items)) updated.push(...data.items);
  }
  return updated;
}
async function archiveItems(items) {
  if (!items.length) return;
  for (let i = 0; i < items.length; i += 100) {
    const chunk = items.slice(i, i + 100);
    await getJson(`${webflowBase}/collections/${COLLECTION_ID}/items`, { method: 'PATCH', headers, body: JSON.stringify({ items: chunk.map(item => ({ id: item.id, isArchived: true, isDraft: false })) }) });
  }
}
async function publish(ids) {
  if (!ids.length) return;
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    await getJson(`${webflowBase}/collections/${COLLECTION_ID}/items/publish`, { method: 'POST', headers, body: JSON.stringify({ itemIds: chunk }) });
  }
}
async function main() {
  const [jobs, existing] = await Promise.all([getBullhornJobs(), getWebflowItems()]);
  const byBullhornId = new Map(existing.map(item => [String(item.fieldData?.['bullhorn-id']), item]));
  const activeIds = new Set(jobs.map(job => String(job.id)));
  const toCreate = jobs.filter(job => !byBullhornId.has(String(job.id)));
  const toUpdate = jobs.filter(job => byBullhornId.has(String(job.id))).map(job => ({ id: byBullhornId.get(String(job.id)).id, job }));
  const toArchive = existing.filter(item => { const id = item.fieldData?.['bullhorn-id']; return id !== undefined && id !== null && !activeIds.has(String(id)) && !item.isArchived; });
  const created = await createItems(toCreate);
  const updated = await updateItems(toUpdate);
  await archiveItems(toArchive);
  const idsToPublish = [...created, ...updated].map(item => item.id).filter(Boolean);
  await publish(idsToPublish);
  console.log(JSON.stringify({ bullhornJobs: jobs.length, created: toCreate.length, updated: toUpdate.length, archived: toArchive.length, published: idsToPublish.length }, null, 2));
}
main().catch(error => { console.error(error); process.exit(1); });
