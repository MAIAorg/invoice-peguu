"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.extractSatErrors = extractSatErrors;
exports.buildFriendlyPacMessage = buildFriendlyPacMessage;
function extractSatErrors(data) {
    const results = [];
    const seen = new Set();
    const visit = (node) => {
        if (node === null || node === undefined)
            return;
        if (typeof node === 'string') {
            const trimmed = node.trim();
            if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
                try {
                    const parsed = JSON.parse(trimmed);
                    visit(parsed);
                }
                catch {
                }
            }
            return;
        }
        if (Array.isArray(node)) {
            for (const item of node) {
                visit(item);
            }
            return;
        }
        if (typeof node === 'object') {
            if ('sat_error_code' in node || 'field' in node) {
                const code = String(node.sat_error_code || node.code || '').trim();
                const field = String(node.field || '').trim();
                const message = String(node.sat_error_message || node.message || '').trim();
                const key = `${code}|${field}`;
                if (!seen.has(key) && (code || field || message)) {
                    seen.add(key);
                    results.push({ code, field, message });
                }
            }
            for (const [k, v] of Object.entries(node)) {
                if (k === 'request_headers')
                    continue;
                visit(v);
            }
        }
    };
    visit(data);
    return results;
}
function mapSingleSatError(err, rfcReceptor) {
    const field = (err.field || '').trim();
    const code = (err.code || '').trim().toUpperCase();
    const rfc = rfcReceptor || 'del cliente';
    if (field === 'ReceptorNombre' || code === 'CFDI40144' || code === 'CFDI40145') {
        return `El nombre del cliente no coincide con el registrado en el SAT para el RFC ${rfc}. Corrígelo tal como aparece en su Constancia de Situación Fiscal.`;
    }
    if (field === 'DomicilioFiscalReceptor' || code === 'CFDI40147' || code === 'CFDI40148') {
        return `El código postal del cliente no coincide con el registrado en el SAT para el RFC ${rfc}. Verifícalo en su Constancia de Situación Fiscal.`;
    }
    if (field === 'RegimenFiscalReceptor' || code === 'CFDI40158') {
        return `El régimen fiscal seleccionado no corresponde al registrado en el SAT para el RFC ${rfc}.`;
    }
    if (field === 'UsoCFDI' || code === 'CFDI40161') {
        return `El uso de CFDI seleccionado no es válido para el régimen fiscal del cliente.`;
    }
    if (field === 'ReceptorRfc' || field === 'Rfc' || code === 'CFDI40143') {
        return `El RFC ${rfc} no está registrado o no está activo en el SAT.`;
    }
    return null;
}
function sanitizeFallbackText(raw) {
    if (!raw || typeof raw !== 'string')
        return '';
    const trimmed = raw.trim();
    if (!trimmed)
        return '';
    if (trimmed.includes('{') ||
        /request_headers/i.test(trimmed) ||
        /"token"\s*:/i.test(trimmed)) {
        return '';
    }
    return trimmed;
}
function buildFriendlyPacMessage(errors, rfcReceptor, fallbackMsg) {
    const list = Array.isArray(errors) ? errors : [];
    const first = list[0];
    const mappedMessages = [];
    const mappedSeen = new Set();
    for (const err of list) {
        const mapped = mapSingleSatError(err, rfcReceptor);
        if (mapped && !mappedSeen.has(mapped)) {
            mappedSeen.add(mapped);
            mappedMessages.push(mapped);
        }
    }
    if (mappedMessages.length > 0) {
        return {
            message: mappedMessages.join(' '),
            error_field: first?.field || undefined,
            error_code: first?.code || undefined,
        };
    }
    const rawSatMsgs = [];
    const rawSeen = new Set();
    for (const err of list) {
        const cleaned = sanitizeFallbackText(err.message);
        if (cleaned && !rawSeen.has(cleaned)) {
            rawSeen.add(cleaned);
            rawSatMsgs.push(cleaned);
        }
    }
    if (rawSatMsgs.length > 0) {
        return {
            message: rawSatMsgs.join(' | '),
            error_field: first?.field || undefined,
            error_code: first?.code || undefined,
        };
    }
    const safeFallback = sanitizeFallbackText(fallbackMsg);
    return {
        message: safeFallback || 'El PAC rechazó la factura. Revisa los datos e intenta de nuevo.',
        error_field: first?.field || undefined,
        error_code: first?.code || undefined,
    };
}
//# sourceMappingURL=pac-errors.util.js.map