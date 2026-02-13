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
exports.processUnresolvedIPs = exports.processEnrichmentTasks = void 0;
/**
 * Company Enrichment Functions
 * Background processes for enriching company data
 */
const https_1 = require("firebase-functions/v2/https");
const admin = __importStar(require("firebase-admin"));
const app_1 = require("firebase-admin/app");
const firestore_1 = require("firebase-admin/firestore");
const ip_resolver_1 = require("./services/ip-resolver");
const apollo_1 = require("./services/apollo");
if (!(0, app_1.getApps)().length) {
    (0, app_1.initializeApp)();
}
// Initialize Firestore
const db = (0, firestore_1.getFirestore)();
/**
 * Process company enrichment tasks
 * Runs every 5 minutes to process pending tasks
 */
exports.processEnrichmentTasks = (0, https_1.onRequest)(async (request, response) => {
    try {
        console.log('Starting enrichment tasks processing');
        // Get pending tasks
        const tasksQuery = await db.collection('tasks')
            .where('type', '==', 'company_enrichment')
            .where('status', '==', 'pending')
            .limit(20)
            .get();
        if (tasksQuery.empty) {
            console.log('No pending enrichment tasks');
            response.status(200).send({ message: 'No pending tasks' });
            return;
        }
        console.log(`Processing ${tasksQuery.size} enrichment tasks`);
        // Process each task
        const writeBatch = db.batch();
        for (const taskDoc of tasksQuery.docs) {
            const task = taskDoc.data();
            try {
                let companyData = null;
                // Try to enrich by domain first
                if (task.domain) {
                    companyData = await (0, apollo_1.enrichCompanyData)(task.domain);
                }
                // If that fails, try to search by name
                if (!companyData && task.companyName) {
                    const searchResults = await (0, apollo_1.searchCompanies)(task.companyName);
                    if (searchResults.length > 0) {
                        // Use the first result
                        companyData = searchResults[0];
                        // Also enrich with full data if we have a domain
                        if (companyData && companyData.primary_domain) {
                            const fullData = await (0, apollo_1.enrichCompanyData)(companyData.primary_domain);
                            if (fullData) {
                                companyData = fullData;
                            }
                        }
                    }
                }
                if (companyData) {
                    // Create or update company record
                    const domain = companyData.primary_domain || task.domain;
                    if (domain) {
                        const companyRef = db.collection('companies').doc(domain);
                        writeBatch.set(companyRef, {
                            ...companyData,
                            lastUpdated: admin.firestore.FieldValue.serverTimestamp()
                        });
                        // Update visit with company ID
                        if (task.visitId) {
                            const visitRef = db.collection('visits').doc(task.visitId);
                            writeBatch.update(visitRef, {
                                companyId: companyRef.id,
                                enrichedCompanyData: true
                            });
                        }
                        // Update session with company ID
                        if (task.sessionId) {
                            const sessionRef = db.collection('sessions').doc(task.sessionId);
                            writeBatch.update(sessionRef, {
                                companyId: companyRef.id,
                                enrichedCompanyData: true
                            });
                        }
                    }
                }
                // Mark task as completed
                writeBatch.update(taskDoc.ref, {
                    status: 'completed',
                    completedAt: admin.firestore.FieldValue.serverTimestamp(),
                    result: companyData ? 'success' : 'not_found'
                });
            }
            catch (error) {
                const err = error;
                console.error(`Error processing task ${taskDoc.id}:`, error);
                // Mark task as failed
                writeBatch.update(taskDoc.ref, {
                    status: 'failed',
                    completedAt: admin.firestore.FieldValue.serverTimestamp(),
                    error: err.message || 'Unknown error'
                });
            }
        }
        // Commit all updates
        await writeBatch.commit();
        console.log('Enrichment tasks processing complete');
        response.status(200).send({ message: 'Tasks processed successfully' });
    }
    catch (error) {
        const err = error;
        console.error('Error processing enrichment tasks:', error);
        response.status(500).send({ error: 'Internal server error' });
    }
});
/**
 * Process unresolved IPs
 * Runs every hour to process visits without company information
 */
exports.processUnresolvedIPs = (0, https_1.onRequest)(async (request, response) => {
    try {
        console.log('Starting unresolved IPs processing');
        // Get visits without company info
        const visitsQuery = await db.collection('visits')
            .where('companyId', '==', null)
            .limit(100)
            .get();
        if (visitsQuery.empty) {
            console.log('No unresolved IPs to process');
            response.status(200).send({ message: 'No unresolved IPs' });
            return;
        }
        console.log(`Processing ${visitsQuery.size} unresolved IPs`);
        // Group by IP to avoid duplicate API calls
        const ipMap = new Map();
        visitsQuery.docs.forEach(doc => {
            const visit = doc.data();
            if (visit.ip) {
                if (!ipMap.has(visit.ip)) {
                    ipMap.set(visit.ip, []);
                }
                ipMap.get(visit.ip)?.push(doc.id);
            }
        });
        // Process each unique IP
        const writeBatch = db.batch();
        for (const [ip, visitIds] of ipMap.entries()) {
            // Resolve company from IP
            const companyInfo = await (0, ip_resolver_1.resolveCompanyFromIP)(ip);
            if (!companyInfo.companyName) {
                console.log(`No company found for IP: ${ip}`);
                continue;
            }
            console.log(`Found company for IP ${ip}: ${companyInfo.companyName} (${companyInfo.source})`);
            // Create a task to enrich this company
            if (companyInfo.companyDomain) {
                const taskRef = db.collection('tasks').doc();
                writeBatch.set(taskRef, {
                    type: 'company_enrichment',
                    domain: companyInfo.companyDomain,
                    companyName: companyInfo.companyName,
                    visitIds: visitIds,
                    createdAt: admin.firestore.FieldValue.serverTimestamp(),
                    status: 'pending'
                });
            }
            // Update all visits with this IP
            for (const visitId of visitIds) {
                const visitRef = db.collection('visits').doc(visitId);
                const updateData = {
                    companyName: companyInfo.companyName,
                    companyIdentificationSource: companyInfo.source,
                    companyIdentificationConfidence: companyInfo.confidence
                };
                if (companyInfo.companyDomain) {
                    updateData.companyDomain = companyInfo.companyDomain;
                }
                writeBatch.update(visitRef, updateData);
            }
            // Also update any sessions with this IP
            const sessionsQuery = await db.collection('sessions')
                .where('ip', '==', ip)
                .where('companyId', '==', null)
                .limit(50)
                .get();
            if (!sessionsQuery.empty) {
                sessionsQuery.docs.forEach(doc => {
                    const sessionRef = db.collection('sessions').doc(doc.id);
                    const updateData = {
                        companyName: companyInfo.companyName,
                        companyIdentificationSource: companyInfo.source,
                        companyIdentificationConfidence: companyInfo.confidence
                    };
                    if (companyInfo.companyDomain) {
                        updateData.companyDomain = companyInfo.companyDomain;
                    }
                    writeBatch.update(sessionRef, updateData);
                });
            }
        }
        // Commit all updates
        await writeBatch.commit();
        console.log('Unresolved IPs processing complete');
        response.status(200).send({ message: 'Unresolved IPs processed successfully' });
    }
    catch (error) {
        const err = error;
        console.error('Error processing unresolved IPs:', error);
        response.status(500).send({ error: 'Internal server error' });
    }
});
//# sourceMappingURL=enrichment.js.map