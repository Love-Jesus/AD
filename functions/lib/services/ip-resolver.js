"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.resolveCompanyFromIP = resolveCompanyFromIP;
/**
 * IP Resolver service
 * Uses multiple methods to identify the company behind an IP address
 */
const dns = __importStar(require("dns"));
const util_1 = require("util");
const admin = __importStar(require("firebase-admin"));
const ipinfo_1 = require("./ipinfo");
// Promisify DNS functions
const reverseLookup = (0, util_1.promisify)(dns.reverse);
/**
 * Resolve company information from an IP address using multiple methods
 */
async function resolveCompanyFromIP(ip) {
    // Result object with confidence score
    const result = {
        companyName: null,
        companyDomain: null,
        source: '',
        confidence: 0,
        rawData: {}
    };
    try {
        // Layer 1: IPinfo
        const ipInfo = await (0, ipinfo_1.getIPInfoFromAPI)(ip);
        if (ipInfo) {
            result.rawData.ipinfo = ipInfo;
            // Extract company name from ASN data
            if (ipInfo.as_name) {
                result.companyName = ipInfo.as_name;
                result.source = 'ipinfo_asn';
                result.confidence = 0.6; // Medium confidence
            }
            else if (ipInfo.org) {
                result.companyName = (0, ipinfo_1.extractCompanyName)(ipInfo.org);
                result.source = 'ipinfo_org';
                result.confidence = 0.5; // Medium confidence
            }
            // Extract domain from ASN data
            if (ipInfo.as_domain) {
                result.companyDomain = ipInfo.as_domain;
            }
        }
        // Layer 2: Reverse DNS
        try {
            const hostnames = await reverseLookup(ip);
            if (hostnames && hostnames.length > 0) {
                result.rawData.dns = hostnames;
                const domain = extractDomainFromHostname(hostnames[0]);
                if (domain && (!result.companyDomain || result.confidence < 0.8)) {
                    result.companyDomain = domain;
                    result.companyName = domainToCompanyName(domain);
                    result.source = 'reverse_dns';
                    result.confidence = 0.8; // High confidence
                }
            }
        }
        catch (error) {
            console.log(`DNS lookup failed for ${ip}: ${error.message || 'Unknown error'}`);
        }
        // Layer 3: IP Range Database
        // Check if this IP belongs to a known corporate IP range
        const companyFromRange = await checkIPRange(ip);
        if (companyFromRange && (!result.companyName || result.confidence < 0.9)) {
            result.companyName = companyFromRange.name;
            result.companyDomain = companyFromRange.domain;
            result.source = 'ip_range';
            result.confidence = 0.9; // Very high confidence
        }
        return result;
    }
    catch (error) {
        console.error('Error resolving company from IP:', error);
        return result;
    }
}
/**
 * Extract domain from hostname
 * Example: "edge-star-mini-shv-01-amt2.facebook.com" → "facebook.com"
 */
function extractDomainFromHostname(hostname) {
    try {
        // Extract domain from hostname
        const parts = hostname.split('.');
        if (parts.length >= 2) {
            // Get the last two parts (e.g., "facebook.com")
            return `${parts[parts.length - 2]}.${parts[parts.length - 1]}`;
        }
    }
    catch (error) {
        console.error('Error extracting domain from hostname:', error);
    }
    return null;
}
/**
 * Convert domain to company name
 * Example: "google.com" → "Google"
 */
function domainToCompanyName(domain) {
    try {
        // Extract the company name from the domain
        const company = domain.split('.')[0];
        // Capitalize the first letter
        return company.charAt(0).toUpperCase() + company.slice(1);
    }
    catch (error) {
        console.error('Error converting domain to company name:', error);
        return domain;
    }
}
/**
 * Check if IP belongs to a known corporate IP range
 */
async function checkIPRange(ip) {
    try {
        const db = admin.firestore();
        // Convert IP to number for range comparison
        const ipNum = ipToNumber(ip);
        // Query IP ranges collection
        const rangesRef = db.collection('ipRanges');
        const snapshot = await rangesRef.get();
        for (const doc of snapshot.docs) {
            const range = doc.data();
            // Check if IP is in range
            if (ipNum >= range.startIp && ipNum <= range.endIp) {
                return {
                    name: range.companyName,
                    domain: range.companyDomain
                };
            }
        }
        return null;
    }
    catch (error) {
        console.error('Error checking IP range:', error);
        return null;
    }
}
/**
 * Convert IP address to number for range comparison
 */
function ipToNumber(ip) {
    try {
        const parts = ip.split('.');
        return ((parseInt(parts[0], 10) << 24) |
            (parseInt(parts[1], 10) << 16) |
            (parseInt(parts[2], 10) << 8) |
            parseInt(parts[3], 10)) >>> 0;
    }
    catch (error) {
        console.error('Error converting IP to number:', error);
        return 0;
    }
}
//# sourceMappingURL=ip-resolver.js.map