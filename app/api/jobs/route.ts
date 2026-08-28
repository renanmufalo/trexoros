import { NextRequest, NextResponse } from 'next/server';

const BH_BASE = process.env.BULLHORN_REST_URL || 'https://rest.bullhornstaffing.com/rest-services';

async function getAccessToken() {
  const token = process.env.BULLHORN_ACCESS_TOKEN;
  if (!token) throw new Error('BULLHORN_ACCESS_TOKEN is not configured');
  return token;
}

export async function GET(req: NextRequest) {
  try {
    const token = await getAccessToken();
    const params = req.nextUrl.searchParams;
    const fields = params.get('fields') || 'id,title,publicDescription,address(city,state,zip),employmentType,dateLastPublished,isOpen,isPublic,publishedZip,salary,salaryUnit,publishedCategory(id,name)';
    const count = Math.min(Number(params.get('count') || 25), 100);
    const start = Math.max(Number(params.get('start') || 0), 0);
    const keyword = params.get('keyword')?.trim();
    const location = params.get('location')?.trim();
    const where = ['isOpen=true', 'isPublic=true', 'isDeleted=false'];
    if (keyword) where.push(`(title LIKE '%${keyword.replace(/'/g, "\\'")}% ' OR publicDescription LIKE '%${keyword.replace(/'/g, "\\'")}%')`);
    if (location) where.push(`address.city LIKE '${location.replace(/'/g, "\\'")}%'`);
    const url = new URL(`${BH_BASE}/search/Job`);
    url.searchParams.set('BhRestToken', token);
    url.searchParams.set('fields', fields);
    url.searchParams.set('where', where.join(' AND '));
    url.searchParams.set('count', String(count));
    url.searchParams.set('start', String(start));
    url.searchParams.set('sort', '-dateLastPublished');
    const response = await fetch(url, { cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) return NextResponse.json(data, { status: response.status });
    return NextResponse.json(data);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Bullhorn request failed' }, { status: 500 });
  }
}
