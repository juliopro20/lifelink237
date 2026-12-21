import {
  CognitoIdentityProviderClient,
  SignUpCommand,
  ConfirmSignUpCommand,
  InitiateAuthCommand,
  AdminUpdateUserAttributesCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import { env, pool } from '../../config/env';
import { AgenticValidatorService, DonorValidationInput } from './agentic-validator.service';

const cognito = new CognitoIdentityProviderClient({ region: env.awsRegion });
const validator = new AgenticValidatorService();

export class AuthService {
  async registerDonorStep1(input: {
    email: string;
    password: string;
    fullName: string;
    region: string;
    consentLaw2010_013: boolean;
    bloodGroup?: string;
  }) {
    const res = await cognito.send(
      new SignUpCommand({
        ClientId: env.cognitoClientId,
        Username: input.email,
        Password: input.password,
        UserAttributes: [
          { Name: 'email', Value: input.email },
          { Name: 'name', Value: input.fullName },
          { Name: 'custom:region', Value: input.region },
          ...(input.bloodGroup ? [{ Name: 'custom:blood_group', Value: input.bloodGroup }] : []),
          { Name: 'custom:kyc_status', Value: 'PENDING_AI_VALIDATION' },
        ],
      })
    );

    if (res.UserSub) {
      await pool.execute(
        `INSERT INTO donor_profiles (cognito_sub, full_name, email, region, blood_group, kyc_status)
         VALUES (?, ?, ?, ?, ?, 'PENDING_OTP')
         ON DUPLICATE KEY UPDATE full_name = VALUES(full_name), region = VALUES(region)`,
        [res.UserSub, input.fullName, input.email, input.region, input.bloodGroup ?? null]
      );
    }

    return {
      userSub: res.UserSub,
      userConfirmed: res.UserConfirmed,
    };
  }

  async confirmDonorOtp(email: string, code: string) {
    await cognito.send(
      new ConfirmSignUpCommand({
        ClientId: env.cognitoClientId,
        Username: email,
        ConfirmationCode: code,
      })
    );

    await pool.execute(
      `UPDATE donor_profiles SET kyc_status = 'PENDING_AI_VALIDATION' WHERE email = ?`,
      [email]
    );
  }

  async validateDonorStep2(sub: string, email: string, payload: DonorValidationInput) {
    const validation = await validator.validateDonor(payload);

    await pool.execute(
      `INSERT INTO donor_validations
        (cognito_sub, email, national_id_hash, date_of_birth, biological_sex, blood_group, consent_law_2010_013, medical_checklist_json, cni_front_key, cni_back_key, status, reasons_json, cooldown_days_remaining, agent_trace_id, locale)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        sub,
        email,
        payload.nationalIdHash,
        payload.dateOfBirth,
        payload.biologicalSex ?? null,
        payload.bloodGroup ?? null,
        payload.consentLaw2010_013,
        payload.medicalChecklist ? JSON.stringify(payload.medicalChecklist) : null,
        payload.cniFrontKey ?? null,
        payload.cniBackKey ?? null,
        validation.status,
        JSON.stringify(validation.reasons),
        validation.cooldownDaysRemaining,
        validation.agentTraceId,
        payload.locale ?? 'en',
      ]
    );

    await pool.execute(
      `UPDATE donor_profiles
       SET blood_group = COALESCE(?, blood_group), kyc_status = ?
       WHERE cognito_sub = ?`,
      [payload.bloodGroup ?? null, validation.status, sub]
    );

    if (email) {
      await cognito
        .send(
          new AdminUpdateUserAttributesCommand({
            UserPoolId: env.cognitoUserPoolId,
            Username: email,
            UserAttributes: [{ Name: 'custom:kyc_status', Value: validation.status }],
          })
        )
        .catch(() => {});
    }

    return validation;
  }

  async login(email: string, password: string) {
    const res = await cognito.send(
      new InitiateAuthCommand({
        AuthFlow: 'USER_PASSWORD_AUTH',
        ClientId: env.cognitoClientId,
        AuthParameters: {
          USERNAME: email,
          PASSWORD: password,
        },
      })
    );
    return res.AuthenticationResult;
  }

  async refresh(refreshToken: string) {
    const res = await cognito.send(
      new InitiateAuthCommand({
        AuthFlow: 'REFRESH_TOKEN_AUTH',
        ClientId: env.cognitoClientId,
        AuthParameters: {
          REFRESH_TOKEN: refreshToken,
        },
      })
    );
    return res.AuthenticationResult;
  }
}