import type { GeneModel } from './genePins'

type Interval = GeneModel['exons'][number]

// Top-level types that are a gene or stand for one. NCBI's GFF also puts
// alignments, repeats and regulatory regions at the top level, named by uuid.
const GENE_TYPE = /(gene|gene_segment|RNA|transcript)$/i

export function mergedIntervals(intervals: Interval[]) {
  const out: Interval[] = []
  for (const iv of [...intervals].sort((a, b) => a.start - b.start)) {
    const last = out.at(-1)
    if (last && iv.start <= last.end) {
      last.end = Math.max(last.end, iv.end)
    } else {
      out.push({ ...iv })
    }
  }
  return out
}

function strandOf(s: string | undefined) {
  return s === '+' ? 1 : s === '-' ? -1 : 0
}

function unescape(value: string) {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

// GTF's `gene_id "ENSG1"`, where GFF3 writes `gene_id=ENSG1`
const GTF_PAIR = /^\s*([^\s=]+)\s+"([^"]*)"\s*$/

function attributes(column: string) {
  const out = new Map<string, string>()
  for (const pair of column.split(';')) {
    const quoted = GTF_PAIR.exec(pair)
    const eq = pair.indexOf('=')
    if (quoted) {
      out.set(quoted[1]!, quoted[2]!)
    } else if (eq > 0) {
      out.set(pair.slice(0, eq).trim(), unescape(pair.slice(eq + 1).trim()))
    }
  }
  return out
}

interface Gff3Row {
  refName: string
  type: string
  start: number
  end: number
  strand: number
  attrs: Map<string, string>
}

function gff3Row(line: string): Gff3Row | undefined {
  const cols = line.split('\t')
  const start = Number(cols[3])
  const end = Number(cols[4])
  if (cols.length < 9 || !Number.isInteger(start) || !Number.isInteger(end)) {
    return undefined
  }
  return {
    refName: cols[0]!,
    type: cols[2]!,
    start: start - 1,
    end,
    strand: strandOf(cols[6]),
    attrs: attributes(cols[8]!),
  }
}

// Whether a row with no `Parent` is its gene's own row, whose span is the
// gene's: never an exon or a CDS, and of the rows `gene_id` alone groups, as a
// GTF's are, only the gene's
const headsGene = ({ type, attrs }: Gff3Row) =>
  !attrs.has('Parent') &&
  (attrs.has('ID') || !attrs.has('gene_id')
    ? type !== 'exon' && type !== 'CDS'
    : /gene$/i.test(type))

const TRANSCRIPT_TYPE = /(transcript|rna)$/i

// The rows one `gene_id` names on a contig, apart by the places they lie at: a
// GTF may give a gene's copies one id, and as one gene they spanned all the
// sequence between them. A place is a run of overlapping gene rows on one
// strand, or where the file has none, of transcripts, as mergeOverlappingByName
// has it for BED. A row outside every place is one of the nearest's
function placesOf(rows: Gff3Row[]) {
  const genes = rows.filter(headsGene)
  const stated = genes.length
    ? genes
    : rows.filter(r => TRANSCRIPT_TYPE.test(r.type))
  const byTranscript = new Map<string, Gff3Row>()
  for (const row of stated.length ? [] : rows) {
    const key = `${row.strand}\t${row.attrs.get('transcript_id') ?? ''}`
    const whole = byTranscript.get(key)
    byTranscript.set(key, {
      ...row,
      start: Math.min(whole?.start ?? row.start, row.start),
      end: Math.max(whole?.end ?? row.end, row.end),
    })
  }
  const spans = stated.length ? stated : [...byTranscript.values()]
  const places: {
    start: number
    end: number
    strand: number
    rows: Gff3Row[]
  }[] = []
  for (const { start, end, strand } of spans.toSorted(
    (a, b) => a.start - b.start,
  )) {
    const open = places.findLast(p => p.strand === strand)
    if (open && start < open.end) {
      open.end = Math.max(open.end, end)
    } else {
      places.push({ start, end, strand, rows: [] })
    }
  }
  if (places.length < 2) {
    return [rows]
  }
  // bp between a row and a place, 0 where they overlap
  const apart = (row: Gff3Row, p: { start: number; end: number }) =>
    Math.max(0, p.start - row.end, row.start - p.end)
  for (const row of rows) {
    const onStrand = places.filter(p => p.strand === row.strand)
    const near = (onStrand.length ? onStrand : places).reduce((best, p) =>
      apart(row, p) < apart(row, best) ? p : best,
    )
    near.rows.push(row)
  }
  return places.map(p => p.rows).filter(members => members.length > 0)
}

/**
 * Genes from GFF3 or GTF lines
 *
 * GFF3 or GTF lines as genes: each top-level feature with the exons of every
 * transcript under it merged, found by climbing `Parent`, or by `gene_id` for a
 * line with neither `ID` nor `Parent`, whose copies at places that do not
 * overlap are a gene each. A gene with no row of its own spans its rows. A gene with no exons is one exon, its whole span. GFF's 1-based closed
 * spans become 0-based half-open.
 *
 * @category Genes and variants
 */
export function genesFromGff3Lines(lines: Iterable<string>): GeneModel[] {
  const rows: Gff3Row[] = []
  for (const line of lines) {
    if (line.startsWith('##FASTA')) {
      break
    }
    const row = line.startsWith('#') ? undefined : gff3Row(line)
    if (row) {
      rows.push(row)
    }
  }
  const parentOf = new Map<string, string>()
  for (const { attrs } of rows) {
    const id = attrs.get('ID')
    const parent = attrs.get('Parent')?.split(',')[0]
    if (id && parent) {
      parentOf.set(id, parent)
    }
  }
  const rootOf = (row: Gff3Row) => {
    let id = row.attrs.get('Parent')?.split(',')[0] ?? row.attrs.get('ID')
    if (!id) {
      return row.attrs.get('gene_id')
    }
    const seen = new Set<string>()
    while (id && parentOf.has(id) && !seen.has(id)) {
      seen.add(id)
      id = parentOf.get(id)
    }
    return id
  }
  const groups = new Map<string, Gff3Row[]>()
  rows.forEach((row, i) => {
    const root = rootOf(row) ?? `#${i}`
    const key = `${row.refName}\t${root}`
    const group = groups.get(key) ?? groups.set(key, []).get(key)!
    group.push(row)
  })
  const byIdAlone = ({ attrs }: Gff3Row) =>
    !attrs.has('ID') && !attrs.has('Parent')
  const genes: GeneModel[] = []
  for (const [key, members] of [...groups].flatMap(([k, group]) =>
    (group.every(byIdAlone) ? placesOf(group) : [group]).map(
      place => [k, place] as const,
    ),
  )) {
    const top = members.find(headsGene)
    if (top && !GENE_TYPE.test(top.type)) {
      continue
    }
    const first = top ?? members[0]!
    const start =
      top?.start ??
      members.reduce((least, r) => Math.min(least, r.start), Infinity)
    const end =
      top?.end ?? members.reduce((most, r) => Math.max(most, r.end), -Infinity)
    const a = first.attrs
    const spans = (type: string) =>
      members
        .filter(r => r.type === type)
        .map(r => ({ start: r.start, end: r.end }))
    const exons = spans('exon')
    const coding = spans('CDS')
    const transcribed = members.some(
      r => r !== top && r.type !== 'exon' && r.type !== 'CDS',
    )
    genes.push({
      name:
        a.get('Name') ??
        a.get('gene_name') ??
        a.get('gene') ??
        a.get('gene_id') ??
        key.split('\t')[1]!,
      refName: first.refName,
      start,
      end,
      strand: first.strand,
      // A range read holds only the rows over its window, so a gene with
      // transcripts but no exon or CDS there is intronic in it. Only a gene
      // with no transcripts, as a bacterium's gene and CDS, is one exon.
      exons: exons.length
        ? mergedIntervals(exons)
        : transcribed
          ? mergedIntervals(coding)
          : [{ start, end }],
      ...(coding.length ? { coding: mergedIntervals(coding) } : {}),
      // `name` finds `Name`, as JBrowse reads a feature's attributes
      fields: Object.fromEntries([
        ...[...a].map(([name, text]) => [name.toLowerCase(), text] as const),
        ...a,
      ]),
    })
  }
  return genes
}

// One gene per run of a name's overlapping records on a contig and strand: a
// gene's
// transcripts merge, and its copies down the contig stay apart, so an amylase
// haplotype's two AMY1C copies 58 kb apart are two genes
export function mergeOverlappingByName<G extends GeneModel>(genes: G[]) {
  const out: G[] = []
  const open = new Map<string, G>()
  for (const g of [...genes].sort((a, b) => a.start - b.start)) {
    const key = `${g.refName}\t${g.strand}\t${g.name}`
    const last = open.get(key)
    if (last && g.start < last.end) {
      last.end = Math.max(last.end, g.end)
      last.exons = mergedIntervals([...last.exons, ...g.exons])
      const coding = [...(last.coding ?? []), ...(g.coding ?? [])]
      if (coding.length) {
        last.coding = mergedIntervals(coding)
      }
    } else {
      const gene = { ...g, exons: mergedIntervals(g.exons) }
      out.push(gene)
      open.set(key, gene)
    }
  }
  return out
}

const BED_HEADER = /^(#|track\s|browser\s)/

/**
 * Genes from BED3 to BED12 text
 *
 * BED3 to BED12 as genes: rows sharing a name and overlapping, the transcripts
 * of one gene, have their blocks merged. A row with no blocks is one exon, its
 * whole span.
 *
 * @category Genes and variants
 */
export function genesFromBed(text: string): GeneModel[] {
  const rows: GeneModel[] = []
  for (const line of text.split('\n')) {
    const cols = line.replace(/\r$/, '').split('\t')
    const start = Number(cols[1])
    const end = Number(cols[2])
    if (
      BED_HEADER.test(line) ||
      cols.length < 3 ||
      !Number.isInteger(start) ||
      !(end > start)
    ) {
      continue
    }
    const refName = cols[0]!
    // `.` is BED's empty field, and as a name it merged every unnamed row
    const name =
      cols[3] && cols[3] !== '.' ? cols[3] : `${refName}:${start + 1}-${end}`
    const sizes = cols[10]
      ?.split(',')
      .filter(s => s !== '')
      .map(Number)
    const starts = cols[11]
      ?.split(',')
      .filter(s => s !== '')
      .map(Number)
    const blocks =
      sizes?.length && sizes.length === starts?.length
        ? sizes.map((size, i) => ({
            start: start + starts[i]!,
            end: start + starts[i]! + size,
          }))
        : [{ start, end }]
    // none where the thick columns are absent, or equal, as for a gene with none
    const coding = blocks
      .map(b => ({
        start: Math.max(b.start, Number(cols[6])),
        end: Math.min(b.end, Number(cols[7])),
      }))
      .filter(b => b.end > b.start)
    rows.push({
      name,
      refName,
      start,
      end,
      strand: strandOf(cols[5]),
      exons: blocks,
      ...(coding.length ? { coding } : {}),
    })
  }
  return mergeOverlappingByName(rows)
}

export type GeneFormat = 'gff3' | 'gtf' | 'bed'

// A BED file's second and third columns are numbers; a GFF3 file's second is
// its source
function sniffedFormat(text: string): GeneFormat {
  const first = text
    .split(/\r?\n/, 1000)
    .find(l => l.trim() !== '' && !BED_HEADER.test(l))
  const cols = first?.split('\t') ?? []
  return /^\d+$/.test(cols[1] ?? '') && /^\d+$/.test(cols[2] ?? '')
    ? 'bed'
    : 'gff3'
}

/**
 * Genes from the text of a GFF3, GTF or BED file, the format found from the
 * first data line where it is left out
 *
 * @category Genes and variants
 */
export function genesFromText(
  text: string,
  format: GeneFormat = sniffedFormat(text),
) {
  return format === 'bed'
    ? genesFromBed(text)
    : genesFromGff3Lines(text.split(/\r?\n/))
}
