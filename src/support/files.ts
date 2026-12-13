// File rules work with Blob and File objects (browsers, Node 18+, Deno, Bun)

export interface FileLike {
  size: number
  type: string
  name?: string
}

export function isFile(value: unknown): value is FileLike {
  return typeof Blob !== 'undefined' && value instanceof Blob
}

export function fileName(file: FileLike): string {
  return typeof file.name === 'string' ? file.name : ''
}

export function fileExtension(file: FileLike): string {
  const name = fileName(file)
  const dot = name.lastIndexOf('.')

  return dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
}

// The common MIME types and their extensions, used to guess an extension like Laravel's `mimes`
const MIME_EXTENSIONS: Record<string, string[]> = {
  'application/json': ['json'],
  'application/msword': ['doc'],
  'application/pdf': ['pdf'],
  'application/rtf': ['rtf'],
  'application/vnd.ms-excel': ['xls'],
  'application/vnd.ms-powerpoint': ['ppt'],
  'application/vnd.oasis.opendocument.spreadsheet': ['ods'],
  'application/vnd.oasis.opendocument.text': ['odt'],
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': ['pptx'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['xlsx'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['docx'],
  'application/x-7z-compressed': ['7z'],
  'application/x-rar-compressed': ['rar'],
  'application/x-tar': ['tar'],
  'application/xml': ['xml'],
  'application/zip': ['zip'],
  'application/gzip': ['gz'],
  'audio/mpeg': ['mp3', 'mpga'],
  'audio/ogg': ['ogg', 'oga'],
  'audio/wav': ['wav'],
  'audio/webm': ['weba'],
  'image/avif': ['avif'],
  'image/bmp': ['bmp'],
  'image/gif': ['gif'],
  'image/heic': ['heic'],
  'image/jpeg': ['jpg', 'jpeg', 'jpe'],
  'image/png': ['png'],
  'image/svg+xml': ['svg', 'svgz'],
  'image/tiff': ['tif', 'tiff'],
  'image/vnd.microsoft.icon': ['ico'],
  'image/webp': ['webp'],
  'text/calendar': ['ics'],
  'text/css': ['css'],
  'text/csv': ['csv'],
  'text/html': ['html', 'htm'],
  'text/markdown': ['md'],
  'text/plain': ['txt', 'text', 'log'],
  'video/mp4': ['mp4'],
  'video/mpeg': ['mpeg', 'mpg'],
  'video/ogg': ['ogv'],
  'video/quicktime': ['mov'],
  'video/webm': ['webm'],
  'video/x-msvideo': ['avi'],
}

/** Extensions the file may have: from its MIME type, or from its name when the type is unknown */
export function guessExtensions(file: FileLike): string[] {
  const fromType = MIME_EXTENSIONS[file.type.toLowerCase()]

  if (fromType) return fromType

  const extension = fileExtension(file)

  return extension ? [extension] : []
}
