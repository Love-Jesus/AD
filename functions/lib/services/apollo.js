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
exports.enrichCompanyData = enrichCompanyData;
exports.searchCompanies = searchCompanies;
/**
 * Apollo API service
 * Uses Apollo API to enrich company data
 */
const admin = __importStar(require("firebase-admin"));
const node_fetch_1 = __importDefault(require("node-fetch"));
// Apollo API configuration
const APOLLO_API_KEY = 'I2ZOR0Rvlmaf2F7VrTW0OA';
const APOLLO_API_URL = 'https://api.apollo.io/api/v1';
// Cache expiration time (7 days in milliseconds)
const CACHE_EXPIRATION = 7 * 24 * 60 * 60 * 1000;
/**
 * Enrich company data using Apollo API
 */
async function enrichCompanyData(domain) {
    try {
        // Check cache first
        const cachedData = await getCompanyFromCache(domain);
        if (cachedData && cachedData.cachedAt && Date.now() - cachedData.cachedAt < CACHE_EXPIRATION) {
            console.log('Using cached Apollo data for', domain);
            return { ...cachedData, cached: true };
        }
        // If not in cache, fetch from API
        console.log('Fetching Apollo data for', domain);
        const response = await (0, node_fetch_1.default)(`${APOLLO_API_URL}/organizations/enrich?domain=${domain}`, {
            method: 'GET',
            headers: {
                'Accept': 'application/json',
                'Cache-Control': 'no-cache',
                'Content-Type': 'application/json',
                'X-API-Key': APOLLO_API_KEY
            }
        });
        if (!response.ok) {
            throw new Error(`Apollo API error: ${response.status}`);
        }
        const data = await response.json();
        if (!data.organization) {
            console.log('No organization data found for', domain);
            return null;
        }
        // Cache the result
        await cacheCompanyData(domain, data.organization);
        return data.organization;
    }
    catch (error) {
        console.error('Error enriching company data:', error);
        return null;
    }
}
/**
 * Search for companies using Apollo API
 */
async function searchCompanies(name) {
    try {
        console.log('Searching Apollo for companies with name:', name);
        const response = await (0, node_fetch_1.default)(`${APOLLO_API_URL}/mixed_companies/search`, {
            method: 'POST',
            headers: {
                'Accept': 'application/json',
                'Cache-Control': 'no-cache',
                'Content-Type': 'application/json',
                'X-API-Key': APOLLO_API_KEY
            },
            body: JSON.stringify({
                q_organization_name: name,
                page: 1,
                per_page: 5
            })
        });
        if (!response.ok) {
            throw new Error(`Apollo API error: ${response.status}`);
        }
        const data = await response.json();
        if (!data.organizations || data.organizations.length === 0) {
            console.log('No companies found for name:', name);
            return [];
        }
        // Cache the results
        for (const org of data.organizations) {
            if (org.primary_domain) {
                await cacheCompanyData(org.primary_domain, org);
            }
        }
        return data.organizations;
    }
    catch (error) {
        console.error('Error searching companies:', error);
        return [];
    }
}
/**
 * Get cached company data from Firestore
 */
async function getCompanyFromCache(domain) {
    try {
        const db = admin.firestore();
        const docRef = db.collection('companies').doc(domain);
        const docSnap = await docRef.get();
        if (docSnap.exists) {
            return docSnap.data();
        }
        return null;
    }
    catch (error) {
        console.error('Error getting cached company data:', error);
        return null;
    }
}
/**
 * Cache company data in Firestore
 */
async function cacheCompanyData(domain, data) {
    try {
        const db = admin.firestore();
        const docRef = db.collection('companies').doc(domain);
        await docRef.set({
            ...data,
            cachedAt: Date.now(),
            domain: domain
        });
    }
    catch (error) {
        console.error('Error caching company data:', error);
    }
}
//# sourceMappingURL=apollo.js.map