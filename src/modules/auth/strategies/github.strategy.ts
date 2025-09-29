import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy, Profile } from 'passport-github2';

import type { Configuration } from '@config';
import { OAuthProfileDto, OAuthProvider } from '../dto';

/**
 * GitHub email interface for type safety
 */
interface GitHubEmail {
  value: string;
  primary: boolean;
  verified: boolean;
}

/**
 * Extended GitHub profile with private JSON data
 */
interface GitHubExtendedProfile extends Profile {
  emails?: GitHubEmail[];
  _json?: {
    avatar_url?: string;
    [key: string]: unknown;
  };
}

/**
 * Type-safe OAuth callback function
 */
type OAuthVerifyCallback = (
  error: Error | null,
  user?: OAuthProfileDto | null,
) => void;

/**
 * GitHub OAuth 2.0 authentication strategy
 *
 * Handles authentication with GitHub accounts using OAuth 2.0.
 * Extracts and normalises user profile information from GitHub.
 */
@Injectable()
export class GitHubStrategy extends PassportStrategy(Strategy, 'github') {
  constructor(private readonly configService: ConfigService<Configuration>) {
    const oauthConfig = configService.get('oauth', { infer: true })!;
    const githubConfig = oauthConfig.github;

    // Only configure the strategy if OAuth is enabled and credentials are present
    if (
      !githubConfig.enabled ||
      !githubConfig.clientId ||
      !githubConfig.clientSecret
    ) {
      // Use placeholder values to prevent strategy initialisation errors
      // The strategy won't be used if OAuth is disabled
      super({
        clientID: 'disabled',
        clientSecret: 'disabled',
        callbackURL:
          githubConfig.callbackUrl ||
          'http://localhost:3000/auth/github/callback',
        scope: ['user:email'],
      });
      return;
    }

    super({
      clientID: githubConfig.clientId,
      clientSecret: githubConfig.clientSecret,
      callbackURL: githubConfig.callbackUrl,
      scope: githubConfig.scope,
    });
  }

  /**
   * Validate and extract user profile from GitHub OAuth response
   *
   * @param accessToken - OAuth access token from GitHub
   * @param refreshToken - OAuth refresh token from GitHub (usually null for GitHub)
   * @param profile - User profile from GitHub
   * @param done - Passport callback function
   */
  validate(
    accessToken: string,
    refreshToken: string,
    profile: GitHubExtendedProfile,
    done: OAuthVerifyCallback,
  ): void {
    try {
      // Extract and normalise the user profile data
      const oauthProfile: OAuthProfileDto = {
        id: profile.id,
        provider: OAuthProvider.GITHUB,
        email: this.extractEmail(profile),
        displayName: profile.displayName || profile.username,
        firstName: this.extractFirstName(profile),
        lastName: this.extractLastName(profile),
        username: profile.username,
        avatarUrl: this.extractAvatarUrl(profile),
        accessToken,
        refreshToken, // GitHub typically doesn't provide refresh tokens
      };

      // Pass the normalised profile to the next handler
      done(null, oauthProfile);
    } catch (error: unknown) {
      const errorMessage =
        error instanceof Error
          ? error
          : new Error('GitHub authentication failed');
      done(errorMessage, undefined);
    }
  }

  /**
   * Extract primary email from GitHub profile
   *
   * @param profile - GitHub user profile
   * @returns Primary email address
   * @throws Error if no email found
   */
  private extractEmail(profile: GitHubExtendedProfile): string {
    if (!profile.emails || profile.emails.length === 0) {
      throw new Error('No email found in GitHub profile');
    }

    // Find primary email or use the first one
    const primaryEmail = profile.emails.find(
      (email: GitHubEmail) => email.primary === true,
    );
    const emailToUse = primaryEmail || profile.emails[0];

    if (!emailToUse?.value) {
      throw new Error('Invalid email in GitHub profile');
    }

    return emailToUse.value;
  }

  /**
   * Extract first name from GitHub profile
   *
   * GitHub provides full name in displayName, need to split it
   *
   * @param profile - GitHub user profile
   * @returns First name or undefined
   */
  private extractFirstName(profile: GitHubExtendedProfile): string | undefined {
    if (!profile.displayName) {
      return undefined;
    }

    const nameParts = profile.displayName.split(' ');
    return nameParts[0] || undefined;
  }

  /**
   * Extract last name from GitHub profile
   *
   * GitHub provides full name in displayName, need to split it
   *
   * @param profile - GitHub user profile
   * @returns Last name or undefined
   */
  private extractLastName(profile: GitHubExtendedProfile): string | undefined {
    if (!profile.displayName) {
      return undefined;
    }

    const nameParts = profile.displayName.split(' ');
    if (nameParts.length < 2) {
      return undefined;
    }

    // Join all parts except the first as last name
    return nameParts.slice(1).join(' ');
  }

  /**
   * Extract avatar URL from GitHub profile
   *
   * @param profile - GitHub user profile
   * @returns Avatar URL or undefined
   */
  private extractAvatarUrl(profile: GitHubExtendedProfile): string | undefined {
    if (!profile.photos || profile.photos.length === 0) {
      // GitHub also provides avatar URL in _json
      return profile._json?.avatar_url;
    }

    return profile.photos[0]?.value;
  }
}
