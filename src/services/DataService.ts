import { storage } from './StorageProvider';
import { SEED_CATALOGS, SEED_ORGANIZATIONS, SEED_USER_STATS } from '../data/seedData';
import { EnvironmentalCatalog, Organization, UserStats, Observation, Campaign, Verification } from '../types';

const KEYS = {
  CATALOGS: 'greenlens_catalogs',
  ORGANIZATIONS: 'greenlens_organizations',
  USER_STATS: 'greenlens_userstats',
  NOTIFICATIONS: 'greenlens_notifications',
  REFERRALS: 'greenlens_referrals',
};

// Initialization hook
let initialized = false;

async function ensureSeeding() {
  if (initialized) return;
  initialized = true;

  const catalogs = await storage.get(KEYS.CATALOGS);
  if (!catalogs) {
    await storage.set(KEYS.CATALOGS, SEED_CATALOGS);
  }
  const orgs = await storage.get(KEYS.ORGANIZATIONS);
  if (!orgs) {
    await storage.set(KEYS.ORGANIZATIONS, SEED_ORGANIZATIONS);
  }
  const stats = await storage.get(KEYS.USER_STATS);
  if (!stats) {
    await storage.set(KEYS.USER_STATS, SEED_USER_STATS);
  }
  const notifs = await storage.get(KEYS.NOTIFICATIONS);
  if (!notifs) {
    await storage.set(KEYS.NOTIFICATIONS, []);
  }
  const refs = await storage.get(KEYS.REFERRALS);
  if (!refs) {
    await storage.set(KEYS.REFERRALS, []);
  }
}

export class DataService {

  // --- Catalogs ---
  static async getCatalogs(): Promise<EnvironmentalCatalog[]> {
    await ensureSeeding();
    return await storage.get<EnvironmentalCatalog[]>(KEYS.CATALOGS) || [];
  }

  static async getCatalog(id: string): Promise<EnvironmentalCatalog | null> {
    const catalogs = await this.getCatalogs();
    return catalogs.find(c => c.id === id) || null;
  }

  static async saveCatalogs(catalogs: EnvironmentalCatalog[]): Promise<void> {
    await ensureSeeding();
    await storage.set(KEYS.CATALOGS, catalogs);
  }

  static async overrideCatalogScore(id: string, envScore: number | null, dirtinessScore: number | "Insufficient Data", isVerified: boolean): Promise<EnvironmentalCatalog | null> {
    const catalogs = await this.getCatalogs();
    const index = catalogs.findIndex(c => c.id === id);
    if (index === -1) return null;
    
    catalogs[index].envScore = envScore;
    catalogs[index].dirtinessScore = dirtinessScore;
    if (isVerified) {
      catalogs[index].status = "VERIFIED CATALOG";
    }
    await this.saveCatalogs(catalogs);
    return catalogs[index];
  }

  // --- Organizations ---
  static async getOrganizations(): Promise<Organization[]> {
    await ensureSeeding();
    return await storage.get<Organization[]>(KEYS.ORGANIZATIONS) || [];
  }

  static async createOrganization(org: any): Promise<Organization> {
    const orgs = await this.getOrganizations();
    const newOrg = { ...org, id: "org_" + Date.now(), impactScore: org.impactScore || 0 };
    orgs.push(newOrg);
    await storage.set(KEYS.ORGANIZATIONS, orgs);
    return newOrg;
  }

  // --- Notifications ---
  static async getNotifications(): Promise<any[]> {
    await ensureSeeding();
    return await storage.get<any[]>(KEYS.NOTIFICATIONS) || [];
  }

  static async addNotification(notif: any): Promise<void> {
    const notifs = await this.getNotifications();
    const newNotif = { ...notif, id: "notif_" + Date.now(), timestamp: new Date().toISOString() };
    notifs.unshift(newNotif);
    await storage.set(KEYS.NOTIFICATIONS, notifs);
  }

  // --- Observations ---
  static async createObservation(obsRaw: any): Promise<void> {
    const catalogs = await this.getCatalogs();
    const index = catalogs.findIndex(c => c.id === obsRaw.catalogId);
    if (index === -1) throw new Error("Catalog not found");

    const newObservation: Observation = {
      ...obsRaw,
      id: "obs_" + Date.now(),
      timestamp: new Date().toISOString(),
      aiClassification: obsRaw.aiClassification || {
        pollutionType: "User Reported",
        severity: "Medium",
        confidence: 0.8,
        tags: ["Manual Tag"],
        suggestedAction: "Awaiting AI Review",
        waterwayProximity: "Unknown",
        isCriticalReport: obsRaw.isCriticalReport,
        whatChanged: obsRaw.whatChanged
      }
    };

    catalogs[index].observations.push(newObservation);

    if (newObservation.isCriticalReport) {
      await this.addNotification({
        type: "CRITICAL",
        areaId: catalogs[index].id,
        areaName: catalogs[index].neighborhood || catalogs[index].townOrArrondissement,
        message: newObservation.whatChanged,
        whatChanged: newObservation.whatChanged
      });
    }

    await this.saveCatalogs(catalogs);
  }

  // --- Campaigns ---
  static async createCampaign(campaignRaw: any): Promise<Campaign> {
    const catalogs = await this.getCatalogs();
    const index = catalogs.findIndex(c => c.id === campaignRaw.catalogId);
    if (index === -1) throw new Error("Catalog not found");

    const newCampaign: Campaign = {
      ...campaignRaw,
      id: "camp_" + Date.now(),
      status: "Active",
      verifications: [],
      verifiedImprovementScore: 0,
      verificationsCount: 0
    };

    catalogs[index].campaigns.push(newCampaign);
    catalogs[index].activeCampaignsCount += 1;
    await this.saveCatalogs(catalogs);
    return newCampaign;
  }

  static async completeCampaign(campaignId: string, afterImage: string): Promise<void> {
    const catalogs = await this.getCatalogs();
    let found = false;
    for (const cat of catalogs) {
      const camp = cat.campaigns.find(c => c.id === campaignId);
      if (camp) {
        camp.status = "Completed";
        camp.afterImage = afterImage;
        cat.activeCampaignsCount = Math.max(0, cat.activeCampaignsCount - 1);
        found = true;
        break;
      }
    }
    if (!found) throw new Error("Campaign not found");
    await this.saveCatalogs(catalogs);
  }

  static async verifyCampaign(campaignId: string, voterEmail: string, improvementLevel: any): Promise<void> {
    const catalogs = await this.getCatalogs();
    let found = false;
    for (const cat of catalogs) {
      const camp = cat.campaigns.find(c => c.id === campaignId);
      if (camp) {
        if (camp.verifications.some(v => v.voterEmail === voterEmail)) throw new Error("Already verified");
        camp.verifications.push({
          id: "v_" + Date.now(),
          campaignId,
          voterEmail,
          timestamp: new Date().toISOString(),
          improvementLevel
        });
        camp.verificationsCount = camp.verifications.length;
        
        let score = 0;
        if (improvementLevel === "Significant") score = 100;
        else if (improvementLevel === "Moderate") score = 50;
        else if (improvementLevel === "Little") score = 20;

        const currentTotal = camp.verifications.reduce((acc, v) => {
          if (v.improvementLevel === "Significant") return acc + 100;
          if (v.improvementLevel === "Moderate") return acc + 50;
          if (v.improvementLevel === "Little") return acc + 20;
          return acc;
        }, 0);
        camp.verifiedImprovementScore = Math.round(currentTotal / camp.verifications.length);

        found = true;
        break;
      }
    }
    if (!found) throw new Error("Campaign not found");
    await this.saveCatalogs(catalogs);
  }

  // --- User Stats / Eco Pulse ---
  static async getUserStats(email: string): Promise<UserStats | null> {
    await ensureSeeding();
    const stats = await storage.get<UserStats>(KEYS.USER_STATS);
    if (!stats || (email && stats.email !== email)) return null;
    return stats;
  }

  static async checkInEcoPulse(data: any): Promise<void> {
     // For demo, just resolve
     return;
  }
  
  static async getInsightsSummary(): Promise<any> {
    // Generate mock insight summary for the sake of offline demo
    return {
      activeAlerts: 12,
      criticalHotspots: 2,
      campaignsCompleted: 8,
      communityScore: 84
    };
  }

  // --- Rejections & Referrals ---
  static async createRejection(data: any): Promise<void> {
    return;
  }

  static async createReferral(data: any): Promise<void> {
    return;
  }
  
  // --- Auth & Configs pass-through (if still needed to simulate offline) ---
  static async getSupabaseConfig(): Promise<any> {
    return { supabaseUrl: "", supabaseAnonKey: "" }; // dummy wrapper
  }

  static async register(userData: any): Promise<any> {
    await ensureSeeding();
    // Simulate user locally
    const stats: UserStats = {
      email: userData.email,
      fullName: userData.fullName || "Eco Ranger",
      contributionsCount: 0,
      verificationsCount: 0,
      level: "Observer",
      xp: 0,
      ecoPulseScore: 50,
      carbonFootprint: 140,
      region: userData.region || "Centre",
      city: userData.city || "Yaoundé",
      townOrArrondissement: userData.townOrArrondissement || "Yaoundé VI",
      neighborhood: userData.neighborhood || "Melen",
      role: userData.role || "Citizen Scientist",
      organizationName: userData.organizationName || undefined
    };
    await storage.set(KEYS.USER_STATS, stats);
    return { userStats: stats, message: "User registered successfully" };
  }

  static async login(userData: any): Promise<any> {
    await ensureSeeding();
    const stats = await storage.get<UserStats>(KEYS.USER_STATS);
    
    // For demo, if local storage has a stat and email kinda matches or is empty, authorize it
    if (stats) {
      if (!userData.email || stats.email === userData.email || !stats.email) {
        return { userStats: stats, message: "Login successful" };
      }
    }
    
    // If we missed local storage, mock one up
    return this.register({ email: userData.email || "test@greenlens.com", fullName: "Eco Scout" });
  }
}
