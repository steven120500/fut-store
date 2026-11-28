// Rango de un mes calendario en hora de Costa Rica (UTC-6, sin horario de verano).
// `mes` viene como "YYYY-MM"; si falta o es inválido, se usa el mes actual en Costa Rica.
const OFFSET_HORAS = 6;

export function mesActualCR() {
  const ahoraCR = new Date(Date.now() - OFFSET_HORAS * 3600 * 1000);
  return `${ahoraCR.getUTCFullYear()}-${String(ahoraCR.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function rangoMes(mes) {
  const valido = typeof mes === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(mes);
  const clave = valido ? mes : mesActualCR();
  const [y, m] = clave.split('-').map(Number);
  return {
    mes: clave,
    inicio: new Date(Date.UTC(y, m - 1, 1, OFFSET_HORAS)), // 1° del mes, 00:00 en CR
    fin: new Date(Date.UTC(y, m, 1, OFFSET_HORAS)),        // 1° del mes siguiente, 00:00 en CR (exclusivo)
  };
}
