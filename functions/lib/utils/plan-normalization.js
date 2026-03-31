"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.hasAiIncludedPlan = exports.normalizePlanType = void 0;
const LEGACY_PLAN_ALIASES = {
    core: 'core',
    team_support: 'core',
    'team-support': 'core',
    human: 'core',
    autonomous: 'autonomous',
    assist_automate: 'autonomous',
    'assist-automate': 'autonomous',
    agency: 'agency'
};
const normalizePlanType = (value) => {
    if (typeof value !== 'string')
        return null;
    const normalized = value.trim().toLowerCase();
    if (!normalized)
        return null;
    return LEGACY_PLAN_ALIASES[normalized] || null;
};
exports.normalizePlanType = normalizePlanType;
const hasAiIncludedPlan = (value) => {
    const plan = (0, exports.normalizePlanType)(value);
    return plan === 'autonomous' || plan === 'agency';
};
exports.hasAiIncludedPlan = hasAiIncludedPlan;
//# sourceMappingURL=plan-normalization.js.map