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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getIPInfoFromAPI = getIPInfoFromAPI;
exports.batchGetIPInfo = batchGetIPInfo;
exports.extractCompanyName = extractCompanyName;
/**
 * IPinfo service for IP-to-company conversion
 * Uses IPinfo API to get company information from IP addresses
 */
const admin = __importStar(require("firebase-admin"));
const node_fetch_1 = __importDefault(require("node-fetch"));
// IPinfo API access token - should be set in environment variables
const IPINFO_ACCESS_TOKEN = process.env.IPINFO_ACCESS_TOKEN || '';
const IPINFO_API_URL = 'https://ipinfo.io';
// Cache expiration time (24 hours in milliseconds)
const CACHE_EXPIRATION = 24 * 60 * 60 * 1000;
/**
 * Get company information from an IP address
 * Uses caching to reduce API calls
 */
async function getIPInfoFromAPI(ip) {
    try {
        // Check cache first
        const cachedData = await getIPInfoFromCache(ip);
        if (cachedData) {
            console.log('Using cached IP info for', ip);
            return { ...cachedData, cached: true };
        }
        // If not in cache, fetch from API
        console.log('Fetching IP info for', ip);
        const response = await (0, node_fetch_1.default)(`${IPINFO_API_URL}/${ip}?token=${IPINFO_ACCESS_TOKEN}`);
        if (!response.ok) {
            throw new Error(`IPinfo API error: ${response.status}`);
        }
        const data = await response.json();
        // Cache the result
        await cacheIPInfo(ip, data);
        return data;
    }
    catch (error) {
        console.error('Error fetching IP info:', error);
        return null;
    }
}
/**
 * Get company information from multiple IP addresses
 * Uses batching to optimize API calls
 */
async function batchGetIPInfo(ips) {
    const results = {};
    // Process in smaller batches to avoid rate limits
    const batchSize = 10;
    for (let i = 0; i < ips.length; i += batchSize) {
        const batch = ips.slice(i, i + batchSize);
        // Process each IP in the batch
        await Promise.all(batch.map(async (ip) => {
            const info = await getIPInfoFromAPI(ip);
            if (info) {
                results[ip] = info;
            }
        }));
        // Add a small delay between batches to avoid rate limits
        if (i + batchSize < ips.length) {
            await new Promise(resolve => setTimeout(resolve, 1000));
        }
    }
    return results;
}
/**
 * Get cached IP info from Firestore
 */
async function getIPInfoFromCache(ip) {
    try {
        const db = admin.firestore();
        const docRef = db.collection('ipInfoCache').doc(ip);
        const docSnap = await docRef.get();
        if (docSnap.exists) {
            const data = docSnap.data();
            // Check if cache is expired
            if (Date.now() - data.cachedAt < CACHE_EXPIRATION) {
                return data;
            }
        }
        return null;
    }
    catch (error) {
        console.error('Error getting cached IP info:', error);
        return null;
    }
}
/**
 * Cache IP info in Firestore
 */
async function cacheIPInfo(ip, data) {
    try {
        const db = admin.firestore();
        const docRef = db.collection('ipInfoCache').doc(ip);
        await docRef.set({
            ...data,
            cachedAt: Date.now(),
        });
    }
    catch (error) {
        console.error('Error caching IP info:', error);
    }
}
/**
 * Extract company name from organization string
 * Example: "AS15169 Google LLC" -> "Google LLC"
 */
function extractCompanyName(org) {
    // Remove AS number if present
    const match = org.match(/AS\d+\s+(.*)/);
    if (match && match[1]) {
        return match[1].trim();
    }
    return org.trim() || null;
}
//# sourceMappingURL=ipinfo.js.map