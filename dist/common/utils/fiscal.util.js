"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.round2 = round2;
exports.xmlEscape = xmlEscape;
exports.normalizeReceptorName = normalizeReceptorName;
exports.cleanFolio = cleanFolio;
exports.computeTotals = computeTotals;
const common_1 = require("@nestjs/common");
const logger = new common_1.Logger('FiscalUtil');
function round2(n) {
    return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}
function xmlEscape(s) {
    return String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/'/g, '&apos;');
}
const REGIME_SUFFIX_PATTERNS = [
    /(?:\s+|,\s*)S\s*\.?\s*A\s*\.?\s*P\s*\.?\s*I\s*\.?(?:\s+|\.)+DE(?:\s+|\.)+C\s*\.?\s*V\s*\.?[\s.,]*$/i,
    /(?:\s+|,\s*)S\s*\.?\s*A\s*\.?\s*B\s*\.?(?:\s+|\.)+DE(?:\s+|\.)+C\s*\.?\s*V\s*\.?[\s.,]*$/i,
    /(?:\s+|,\s*)S\s*\.?\s*A\s*\.?\s*S\s*\.?(?:\s+|\.)+DE(?:\s+|\.)+C\s*\.?\s*V\s*\.?[\s.,]*$/i,
    /(?:\s+|,\s*)S\s*\.?\s*A\s*\.?(?:\s+|\.)+DE(?:\s+|\.)+C\s*\.?\s*V\s*\.?[\s.,]*$/i,
    /(?:\s+|,\s*)S\s*\.?(?:\s+|\.)+DE(?:\s+|\.)+R\s*\.?\s*L\s*\.?(?:\s+|\.)+DE(?:\s+|\.)+C\s*\.?\s*V\s*\.?[\s.,]*$/i,
    /(?:\s+|,\s*)S\s*\.?\s*P\s*\.?\s*R\s*\.?(?:\s+|\.)+DE(?:\s+|\.)+R\s*\.?\s*L\s*\.?[\s.,]*$/i,
    /(?:\s+|,\s*)S\s*\.?(?:\s+|\.)+DE(?:\s+|\.)+R\s*\.?\s*L\s*\.?[\s.,]*$/i,
    /(?:\s+|,\s*)S\s*\.?\s*A\s*\.?\s*S\s*\.?[\s.,]*$/i,
    /(?:\s+|,\s*)S\s*\.?\s*C\s*\.?\s*P\s*\.?[\s.,]*$/i,
    /(?:\s+|,\s*)S\s*\.?\s*C\s*\.?[\s.,]*$/i,
    /(?:\s+|,\s*)A\s*\.?\s*C\s*\.?[\s.,]*$/i,
    /(?:\s+|,\s*)S\s*\.?\s*A\s*\.?[\s.,]*$/i,
];
function normalizeReceptorName(name) {
    const originalUpper = String(name || '')
        .toUpperCase()
        .replace(/\s+/g, ' ')
        .trim();
    if (!originalUpper)
        return '';
    let cleaned = originalUpper;
    let changed = true;
    while (changed) {
        changed = false;
        for (const pattern of REGIME_SUFFIX_PATTERNS) {
            if (pattern.test(cleaned)) {
                cleaned = cleaned.replace(pattern, '').replace(/[\s.,]+$/g, '').trim();
                changed = true;
                break;
            }
        }
    }
    cleaned = cleaned.replace(/[\s.,]+$/g, '').trim();
    return cleaned || originalUpper;
}
function cleanFolio(serie, folio) {
    const cleanSerie = String(serie || '').trim();
    let f = String(folio || '').trim();
    if (!cleanSerie || !f)
        return f;
    const escapedSerie = cleanSerie.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const prefixRegex = new RegExp(`^${escapedSerie}(?:-|\\s+)`, 'i');
    while (prefixRegex.test(f)) {
        const next = f.replace(prefixRegex, '').trim();
        if (!next)
            break;
        f = next;
    }
    return f;
}
function computeTotals(conceptosInput, targetTotal, ivaRate = 0.16) {
    const list = Array.isArray(conceptosInput) ? conceptosInput : [];
    const items = list.map((c) => {
        const cantidad = Number(c.cantidad ?? 1);
        const valor = Number(c.valor_unitario ?? c.valorUnitario ?? c.valor ?? 0);
        const rawImporte = c.importe !== undefined && c.importe !== null && c.importe !== ''
            ? Number(c.importe)
            : cantidad * valor;
        const importe = round2(rawImporte);
        const rawObj = String(c.objeto_imp ?? c.objetoImp ?? '02').trim();
        const objetoImpCode = rawObj.startsWith('01')
            ? '01'
            : rawObj.startsWith('03')
                ? '03'
                : rawObj.startsWith('04')
                    ? '04'
                    : '02';
        const iva = objetoImpCode === '02' ? round2(importe * ivaRate) : 0;
        return {
            ...c,
            importe,
            iva,
            objetoImpCode,
        };
    });
    const subTotal = round2(items.reduce((acc, it) => acc + it.importe, 0));
    const baseIva = round2(items.reduce((acc, it) => acc + (it.objetoImpCode === '02' ? it.importe : 0), 0));
    let totalIva = round2(items.reduce((acc, it) => acc + it.iva, 0));
    let ajusteCentavos = 0;
    if (targetTotal !== undefined && Number.isFinite(targetTotal) && targetTotal > 0) {
        const targetRounded = round2(targetTotal);
        let diff = round2(targetRounded - round2(subTotal + totalIva));
        const taxableIndices = items
            .map((it, idx) => ({ idx, importe: it.importe, taxable: it.objetoImpCode === '02' }))
            .filter((x) => x.taxable)
            .sort((a, b) => b.importe - a.importe)
            .map((x) => x.idx);
        const maxAllowedDiff = round2(0.01 * taxableIndices.length);
        if (diff !== 0 && taxableIndices.length > 0 && Math.abs(diff) <= maxAllowedDiff + 1e-9) {
            let remainingCents = Math.round(diff * 100);
            const stepCents = remainingCents > 0 ? 1 : -1;
            const stepAmount = stepCents / 100;
            let progress = true;
            while (remainingCents !== 0 && progress) {
                progress = false;
                for (const idx of taxableIndices) {
                    if (remainingCents === 0)
                        break;
                    const item = items[idx];
                    const low = Math.floor((item.importe - 0.005) * ivaRate * 100 + 1e-9) / 100;
                    const high = Math.ceil((item.importe + 0.005) * ivaRate * 100 - 1e-9) / 100;
                    const candidateIva = round2(item.iva + stepAmount);
                    if (candidateIva >= low - 1e-9 && candidateIva <= high + 1e-9) {
                        item.iva = candidateIva;
                        remainingCents -= stepCents;
                        ajusteCentavos += stepCents;
                        progress = true;
                    }
                }
            }
            totalIva = round2(items.reduce((acc, it) => acc + it.iva, 0));
            if (remainingCents !== 0) {
                logger.warn(`No se pudo cuadrar por completo targetTotal=${targetRounded} dentro del rango SAT. Diferencia restante: ${(remainingCents / 100).toFixed(2)}`);
            }
        }
        else if (diff !== 0) {
            logger.warn(`No se ajustó targetTotal=${targetRounded}: diferencia ${diff.toFixed(2)} excede el máximo permitido de 0.01 por concepto gravado (${maxAllowedDiff.toFixed(2)}).`);
        }
    }
    const total = round2(subTotal + totalIva);
    return {
        conceptos: items,
        subTotal,
        baseIva,
        totalIva,
        total,
        ajusteCentavos,
    };
}
//# sourceMappingURL=fiscal.util.js.map