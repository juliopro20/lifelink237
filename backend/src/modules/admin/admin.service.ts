import {
  CognitoIdentityProviderClient,
  AdminCreateUserCommand,
  AdminAddUserToGroupCommand,
  AdminRemoveUserFromGroupCommand,
  AdminSetUserPasswordCommand,
  AdminEnableUserCommand,
  AdminDisableUserCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import { env, pool } from '../../config/env';

const cognito = new CognitoIdentityProviderClient({ region: env.awsRegion });

export type FacilityGroup = 'HOSPITAL' | 'CLINIC' | 'COURIER';

export class AdminService {
  async createFacilityCredentials(
    input: {
      email: string;
      temporaryPassword: string;
      facilityName: string;
      facilityId: string;
      region: string;
      group: FacilityGroup;
    },
    createdBySub: string
  ) {
    const created = await cognito.send(
      new AdminCreateUserCommand({
        UserPoolId: env.cognitoUserPoolId,
        Username: input.email,
        TemporaryPassword: input.temporaryPassword,
        UserAttributes: [
          { Name: 'email', Value: input.email },
          { Name: 'email_verified', Value: 'true' },
          { Name: 'name', Value: input.facilityName },
          { Name: 'custom:facility_id', Value: input.facilityId },
          { Name: 'custom:region', Value: input.region },
        ],
      })
    );

    await cognito.send(
      new AdminAddUserToGroupCommand({
        UserPoolId: env.cognitoUserPoolId,
        Username: input.email,
        GroupName: input.group,
      })
    );

    await pool.execute(
      `INSERT INTO health_facilities
        (facility_id, facility_name, facility_type, region, cognito_username, created_by_sub)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        input.facilityId,
        input.facilityName,
        input.group,
        input.region,
        input.email,
        createdBySub,
      ]
    );

    return created.User;
  }

  async resetFacilityPassword(username: string, newPassword: string, permanent = false) {
    await cognito.send(
      new AdminSetUserPasswordCommand({
        UserPoolId: env.cognitoUserPoolId,
        Username: username,
        Password: newPassword,
        Permanent: permanent,
      })
    );
  }

  async updateFacilityStatus(username: string, enabled: boolean) {
    await cognito.send(
      enabled
        ? new AdminEnableUserCommand({ UserPoolId: env.cognitoUserPoolId, Username: username })
        : new AdminDisableUserCommand({ UserPoolId: env.cognitoUserPoolId, Username: username })
    );

    await pool.execute(
      `UPDATE health_facilities SET is_active = ? WHERE cognito_username = ?`,
      [enabled, username]
    );
  }

  async updateUserRole(username: string, group: string, action: 'ADD' | 'REMOVE') {
    const cmd =
      action === 'ADD'
        ? new AdminAddUserToGroupCommand({
            UserPoolId: env.cognitoUserPoolId,
            Username: username,
            GroupName: group,
          })
        : new AdminRemoveUserFromGroupCommand({
            UserPoolId: env.cognitoUserPoolId,
            Username: username,
            GroupName: group,
          });

    await cognito.send(cmd);
  }
}