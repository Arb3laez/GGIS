import fs from 'node:fs/promises';
import path from 'node:path';
import { BUSINESS_UNIT_LABELS, type Quote } from '@ggis/domain';

/** Nombre válido como carpeta o archivo en Windows (conserva tildes y ñ). */
export function folderName(s: string, max = 80): string {
  const clean = s
    // Los caracteres de control (\u0000-\u001f) se quitan a propósito: Windows no los admite.
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
    .replace(/[. ]+$/, '');
  return clean || 'Sin nombre';
}

/** Archivos de una oferta guardada (rutas relativas a la carpeta de ofertas). */
export interface SavedOffer {
  folder: string;
  files: string[];
}

/**
 * Guarda la oferta en la carpeta de ofertas (en Docker, la carpeta de Dropbox de este equipo,
 * que el programa de Dropbox sincroniza): <unidad>/<OT - cliente>/archivos.
 * Si el archivo ya existe se reemplaza: así queda siempre la última versión de la oferta.
 */
export class OfferFolder {
  constructor(private readonly dir: string | undefined) {}

  get enabled(): boolean {
    return !!this.dir;
  }

  async save(quote: Quote, files: Array<{ name: string; content: Buffer }>): Promise<SavedOffer> {
    if (!this.dir) throw new Error('Carpeta de ofertas no configurada.');
    const unit = quote.businessUnit ? BUSINESS_UNIT_LABELS[quote.businessUnit] : 'Sin unidad';
    const rel = path.join(
      folderName(unit),
      folderName(`${quote.number} - ${quote.client.name || 'Cliente'}`),
    );
    const target = path.join(this.dir, rel);
    await fs.mkdir(target, { recursive: true });
    const written: string[] = [];
    for (const f of files) {
      const name = folderName(f.name, 150);
      // Se escribe a un temporal y se renombra: Dropbox nunca sube un archivo a medio escribir.
      const tmp = path.join(target, `.${name}.tmp`);
      await fs.writeFile(tmp, f.content);
      await fs.rename(tmp, path.join(target, name));
      written.push(path.join(rel, name));
    }
    return { folder: rel, files: written };
  }
}
