import "dotenv/config";
import passport from "passport";
import { Octokit } from "@octokit/rest";
import { encryptToken } from './utils/encryption';
import { Strategy as GithubStrategy, type Profile as GithubProfile } from "passport-github2";
import { Strategy as GoogleStrategy, type Profile as GoogleProfile } from "passport-google-oauth20";
import { prisma } from "./db";


passport.use(
    new GithubStrategy(
        {
            clientID: process.env.GITHUB_CLIENT_ID as string,
            clientSecret: process.env.GITHUB_CLIENT_SECRET as string,
            callbackURL: process.env.GITHUB_CALLBACK_URL as string
        },
        async (accessToken: string, refreshToken: string, profile: GithubProfile, done: any) => {
            try {

                const { data: emails } = await new Octokit({
                    auth: accessToken
                }).users.listEmailsForAuthenticatedUser();

                const email = emails.find(
                    item => item.primary && item.verified
                )?.email;

                if (!email) {
                    return done(null, false, {
                        message: "A verified GitHub email is required."
                    });
                }

                // 1. Look up the identity, not the user
                const identity = await prisma.userIdentity.findUnique({
                    where: {
                        provider_providerId: {
                            provider: "GITHUB",
                            providerId: profile.id
                        }
                    },
                    include: { user: true } // Get the user attached to this identity
                });

                let user = identity?.user;

                // 2. If no identity exists, check if the email is already registered
                if (!user) {
                    const existingUserByEmail = await prisma.user.findUnique({
                        where: { email }
                    });

                    // SECURITY: Never auto-link OAuth to an existing account
                    if (existingUserByEmail) {
                        return done(null, false, {
                            message: "An account with this email already exists. Please sign in using your existing method."
                        });
                    }

                    // 3. Create a brand new user
                    user = await prisma.user.create({
                        data: {
                            name: profile.displayName || profile.username || "Github_User",
                            email,
                            emailVerified: true
                        }
                    });

                    // 4. Create the identity link
                    await prisma.userIdentity.create({
                        data: {
                            provider: "GITHUB",
                            providerId: profile.id,
                            userId: user.id
                        }
                    });
                }

                // 5. ALWAYS save the fresh access token for installation verification
                if (accessToken) {
                    user = await prisma.user.update({
                        where: { id: user.id },
                        data: { githubAccessTokenEncrypted: encryptToken(accessToken) }
                    });
                }

                return done(null, user);
            } catch (error) {
                return done(error, null);
            }
        }
    )
);


passport.use(
    new GoogleStrategy({
        clientID: process.env.GOOGLE_CLIENT_ID as string,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET as string,
        callbackURL: process.env.GOOGLE_CALLBACK_URL
    },
        async (accessToken: string, refreshToken: string, profile: GoogleProfile, done: any) => {
            try {

                const response = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
                    headers: { Authorization: `Bearer ${accessToken}` }
                });
                if (!response.ok) throw new Error("Google userinfo request failed");
                const info = await response.json() as { sub?: string; email?: string; email_verified?: boolean };
                const email = info.sub === profile.id && info.email_verified === true &&
                    typeof info.email === "string" ? info.email : undefined;

                if (!email) {
                    return done(new Error("No email found from Google"), null);
                }

                // 1. Look up the identity
                const identity = await prisma.userIdentity.findUnique({
                    where: {
                        provider_providerId: {
                            provider: "GOOGLE",
                            providerId: profile.id
                        }
                    },
                    include: { user: true }
                });

                let user = identity?.user;

                // 2. If no identity, check for existing email
                if (!user) {
                    const existingUserByEmail = await prisma.user.findUnique({
                        where: { email }
                    });

                    // SECURITY: Never auto-link OAuth
                    if (existingUserByEmail) {
                        return done(null, false, {
                            message: "An account with this email already exists. Please sign in using your existing method."
                        });
                    }

                    // 3. Create a brand new user
                    user = await prisma.user.create({
                        data: {
                            name: profile.displayName || "Google User",
                            email,
                            emailVerified: true
                        }
                    });

                    // 4. Create the identity link
                    await prisma.userIdentity.create({
                        data: {
                            provider: "GOOGLE",
                            providerId: profile.id,
                            userId: user.id
                        }
                    });
                }

                return done(null, user);
            } catch (error) {
                return done(error, null);
            }
        }
    )
);

export default passport;