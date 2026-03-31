import { fetchUserTeamsDirectly } from './getUserTeams';
import { logger } from '@/utils/logger';

/**
 * Global team cache to eliminate duplicate getUserTeams calls
 * Singleton pattern ensures all components share the same cached data
 */
class TeamCache {
  private static instance: TeamCache;
  private teams: string[] | null = null;
  private lastFetch: number = 0;
  private readonly CACHE_DURATION = 5 * 60 * 1000; // 5 minutes
  private fetching: Promise<string[]> | null = null;

  private constructor() {}

  static getInstance(): TeamCache {
    if (!TeamCache.instance) {
      TeamCache.instance = new TeamCache();
    }
    return TeamCache.instance;
  }

  /**
   * Get user teams with caching
   * Returns cached data if available and not expired
   * Prevents multiple simultaneous calls
   */
  async getUserTeams(): Promise<string[]> {
    const now = Date.now();

    // Return cached data if still valid
    if (this.teams && (now - this.lastFetch) < this.CACHE_DURATION) {
      logger.debug('Returning cached user teams:', this.teams.length, 'teams');
      return this.teams;
    }

    // If already fetching, wait for that request
    if (this.fetching) {
      logger.debug('Waiting for existing team fetch request');
      return this.fetching;
    }

    // Start new fetch
    logger.debug('Fetching fresh user teams from database');
    this.fetching = this.fetchFreshTeams();

    try {
      this.teams = await this.fetching;
      this.lastFetch = now;
      logger.info(`User belongs to teams: ${this.teams.join(', ')}`);
      return this.teams;
    } catch (error) {
      if (this.teams && this.teams.length > 0) {
        logger.warn('Team fetch failed; returning stale cached teams as fallback', error);
        return this.teams;
      }
      throw error;
    } finally {
      this.fetching = null;
    }
  }

  /**
   * Force refresh the cache
   */
  async refresh(): Promise<string[]> {
    logger.debug('Forcing team cache refresh');
    this.teams = null;
    this.lastFetch = 0;
    return this.getUserTeams();
  }

  /**
   * Clear the cache
   */
  clear(): void {
    logger.debug('Clearing team cache');
    this.teams = null;
    this.lastFetch = 0;
    this.fetching = null;
  }

  /**
   * Check if cache is valid
   */
  isValid(): boolean {
    return this.teams !== null && (Date.now() - this.lastFetch) < this.CACHE_DURATION;
  }

  private async fetchFreshTeams(): Promise<string[]> {
    return await fetchUserTeamsDirectly();
  }
}

// Export singleton instance
export const teamCache = TeamCache.getInstance();

// Export the class for testing purposes
export { TeamCache };
