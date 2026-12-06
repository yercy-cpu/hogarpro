import { useI18n } from '../../i18n/I18n';
import RegionalInfo from '../RegionalInfo';

export function HowItWorks() {
  const { tx } = useI18n();
  return (
    <>
      <div className="page-head">
        <p className="eyebrow">{tx('ASÍ FUNCIONA HOGARPRO')}</p>
        <h1>{tx('Tu servicio, paso a paso')}</h1>
        <p>{tx('Un recorrido sencillo para conectar lo que necesita tu hogar con la persona que puede ayudarte.')}</p>
      </div>
      <div className="grid-3">
        {[
          [
            '01',
            tx('Encuentra tu profesional'),
            tx('Explora las categorías y conoce la experiencia, los servicios y la zona de atención de cada profesional.'),
          ],
          [
            '02',
            tx('Cuéntanos qué necesitas'),
            tx('Describe el problema, añade imágenes si lo deseas y confirma dónde y cuándo necesitas la atención.'),
          ],
          [
            '03',
            tx('Sigue tu solicitud'),
            tx('El profesional responde desde su cuenta. Consulta la aceptación, el rechazo o la finalización en Mis solicitudes.'),
          ],
        ].map(([n, t, d]) => (
          <article className="card how-card" key={n}>
            <div className="number">{n}</div>
            <h2>{t}</h2>
            <p>{d}</p>
          </article>
        ))}
      </div>
      <div style={{ marginTop: 36 }}>
        <a className="btn btn-primary" href="/servicios">
          {tx('Explorar servicios')}
        </a>
      </div>
      <RegionalInfo />
    </>
  );
}

export default HowItWorks;
