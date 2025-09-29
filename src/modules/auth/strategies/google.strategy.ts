import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy, Profile } from 'passport-google-oauth20';

import type { Configuration } from '@config';
import { OAuthProfileDto, OAuthProvider } from '../dto';

/**
 * Type-safe OAuth callback function
 */
type OAuthVerifyCallback = (
  error: Error | null,
  user?: OAuthProfileDto | null,
) => void;

/**
 * Google OAuth 2.0 authentication strategy
 *
 * Handles authentication with Google accounts using OAuth 2.0.
 * Extracts and normalises user profile information from Google.
 */
@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
  constructor(private readonly configService: ConfigService<Configuration>) {
    const oauthConfig = configService.get('oauth', { infer: true })!;
    const googleConfig = oauthConfig.google;

    // Only configure the strategy if OAuth is enabled and credentials are present
    if (
      !googleConfig.enabled ||
      !googleConfig.clientId ||
      !googleConfig.clientSecret
    ) {
      // Use placeholder values to prevent strategy initialisation errors
      // The strategy won't be used if OAuth is disabled
      super({
        clientID: 'disabled',
        clientSecret: 'disabled',
        callbackURL:
          googleConfig.callbackUrl ||
          'http://localhost:3000/auth/google/callback',
        scope: ['email', 'profile'],
      });
      return;
    }

    super({
      clientID: googleConfig.clientId,
      clientSecret: googleConfig.clientSecret,
      callbackURL: googleConfig.callbackUrl,
      scope: googleConfig.scope,
    });
  }

  /**
   * Validate and extract user profile from Google OAuth response
   *
   * @param accessToken - OAuth access token from Google
   * @param refreshToken - OAuth refresh token from Google
   * @param profile - User profile from Google
   * @param done - Passport callback function
   */
  validate(
    accessToken: string,
    refreshToken: string,
    profile: Profile,
    done: OAuthVerifyCallback,
  ): void {
    try {
      // Extract and normalise the user profile data
      const oauthProfile: OAuthProfileDto = {
        id: profile.id,
        provider: OAuthProvider.GOOGLE,
        email: this.extractEmail(profile),
        displayName: profile.displayName,
        firstName: profile.name?.givenName,
        lastName: profile.name?.familyName,
        username: undefined, // Google doesn't provide username
        avatarUrl: this.extractAvatarUrl(profile),
        accessToken,
        refreshToken,
      };

      // Pass the normalised profile to the next handler
      done(null, oauthProfile);
    } catch (error: unknown) {
      const errorMessage =
        error instanceof Error
          ? error
          : new Error('Google authentication failed');
      done(errorMessage, undefined);
    }
  }

  /**
   * Extract primary email from Google profile
   *
   * @param profile - Google user profile
   * @returns Primary email address
   * @throws Error if no email found
   */
  private extractEmail(profile: Profile): string {
    if (!profile.emails || profile.emails.length === 0) {
      throw new Error('No email found in Google profile');
    }

    // Find verified email or use the first one
    const verifiedEmail = profile.emails.find(email => email.verified);
    const primaryEmail = verifiedEmail || profile.emails[0];

    if (!primaryEmail?.value) {
      throw new Error('Invalid email in Google profile');
    }

    return primaryEmail.value;
  }

  /**
   * Extract avatar URL from Google profile
   *
   * @param profile - Google user profile
   * @returns Avatar URL or undefined
   */
  private extractAvatarUrl(profile: Profile): string | undefined {
    if (!profile.photos || profile.photos.length === 0) {
      return undefined;
    }

    // Get the first photo URL and remove size parameter for better quality
    const photoUrl = profile.photos[0]?.value;
    if (!photoUrl) {
      return undefined;
    }

    // Remove the size parameter to get original size
    return photoUrl.replace(/\?sz=\d+/, '?sz=200');
  }
}
