import type { ReactNode } from 'react';
import { Cctv, FireExtinguisher, Flame, KeyRound, Layers, MapPin, Sparkles, Tag } from 'lucide-react';
import {
  itemsFromTemplate,
  SOLUTION_IMAGE_PROMPTS,
  SOLUTION_TEMPLATES,
  SOLUTION_UNIT,
  SOLUTIONS,
  type QuoteDraft,
  type Solution,
} from '@ggis/domain';
import { useConfirm } from '../../../shared/confirm';
import { SectionTitle } from '../../../shared/SectionTitle';

import { useDraft, useEdit } from '../store';

const ICONS: Record<Solution, ReactNode> = {
  cctv: <Cctv size={20} />,
  fire_detection: <Flame size={20} />,
  fire_suppression: <FireExtinguisher size={20} />,
  access_control: <KeyRound size={20} />,
  anti_theft: <Tag size={20} />,
  solt: <MapPin size={20} />,
  custom: <Sparkles size={20} />,
};

/** Imagen alusiva generada con IA (no es foto real de la web ni imagen propia subida desde el PC). */
function isGenerated(r: NonNullable<QuoteDraft['research']>, id: string | null): boolean {
  return (
    !!id && !r.photos.some((p) => p.attachmentId === id) && !r.uploads.some((u) => u.attachmentId === id)
  );
}

/** Lo que se reemplaza al pasar a otra solución, para avisarlo antes de hacerlo. */
function changesOnSwitch(d: QuoteDraft): string[] {
  const out: string[] = [];
  const texts = Object.values(d.offerTexts ?? {}).filter((v) => v.trim()).length;
  if (texts) out.push(`${texts} texto${texts === 1 ? '' : 's'} de la oferta que cambiaste.`);
  if (d.offerEdits?.edits.length)
    out.push('Los cambios hechos directamente sobre la oferta («Editar textos»).');
  const r = d.research;
  if (r?.proposalText.trim()) out.push('El texto de «La oportunidad» de la investigación.');
  if (r && (r.project.trim() || r.risks.length)) out.push('El proyecto y los riesgos de la investigación.');
  if (r && (isGenerated(r, r.images.need) || isGenerated(r, r.images.solution)))
    out.push('Las imágenes generadas con IA (tus fotos y las de la web se conservan).');
  return out;
}

/**
 * Pasa la cotización a otra solución: unidad de negocio y textos de la oferta de la solución nueva.
 * Los ítems NO se tocan (solo se cargan los típicos si la cotización no tiene ninguno). Se borra lo
 * que hablaba de la anterior (textos cambiados, ediciones sobre la oferta, texto de la investigación
 * e imágenes de IA) para que la oferta no mezcle servicios.
 */
function switchSolution(x: QuoteDraft, key: Solution) {
  x.solution = key;
  if (!x.items.some((i) => i.description.trim())) x.items = itemsFromTemplate(key);
  x.businessUnit = SOLUTION_UNIT[key] ?? x.businessUnit;
  x.offerTexts = {};
  x.offerEdits = null;
  const r = x.research;
  if (!r) return;
  r.proposalText = '';
  r.project = '';
  r.risks = [];
  if (key !== 'custom') r.imagePrompts = { ...SOLUTION_IMAGE_PROMPTS[key] };
  if (isGenerated(r, r.images.need)) r.images.need = null;
  if (isGenerated(r, r.images.solution)) r.images.solution = null;
}

export function SolutionPicker() {
  const d = useDraft();
  const edit = useEdit();
  const confirm = useConfirm();
  const filled = d.items.filter((i) => i.description.trim()).length;

  async function choose(key: Solution) {
    const label = SOLUTION_TEMPLATES[key].label;
    // La misma solución: los ítems se conservan; solo se cargan los típicos si no hay ninguno.
    if (d.solution === key) {
      if (filled === 0) edit((x) => void (x.items = itemsFromTemplate(key)));
      return;
    }
    const changes = changesOnSwitch(d);
    if (
      changes.length &&
      !(await confirm({
        title: `¿Cambiar la cotización a ${label}?`,
        message: `La oferta y el cotizador pasan a ${label}: unidad de negocio y párrafos de esta solución. Tus ${filled ? `${filled} ítem${filled === 1 ? '' : 's'} se quedan como están` : 'ítems: se cargan los típicos'}. Se borra lo que hablaba de la solución anterior:`,
        details: (
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {changes.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        ),
        confirmLabel: `Cambiar a ${label}`,
        cancelLabel: 'Cancelar',
        tone: 'danger',
      }))
    )
      return;
    edit((x) => switchSolution(x, key));
  }

  return (
    <section className="card" id="solucion" aria-labelledby="solution-title">
      <SectionTitle icon={<Layers size={16} />} id="solution-title">
        ¿Qué solución necesita el cliente?
      </SectionTitle>
      <div className="sub">
        Elige una para usar los párrafos de la oferta de esa solución. Si la cotización no tiene ítems, se
        cargan los típicos; si ya tiene, se conservan.
      </div>
      <div className="solutions">
        {SOLUTIONS.map((key) => (
          <button
            key={key}
            type="button"
            className={`sol-btn${d.solution === key ? ' active' : ''}`}
            aria-pressed={d.solution === key}
            onClick={() => void choose(key)}
          >
            {ICONS[key]}
            {SOLUTION_TEMPLATES[key].label}
          </button>
        ))}
      </div>
    </section>
  );
}
