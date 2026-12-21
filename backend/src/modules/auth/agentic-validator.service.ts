export interface DonorValidationInput {
  dateOfBirth: string; // YYYY-MM-DD
  biologicalSex?: 'MALE' | 'FEMALE' | 'OTHER';
  bloodGroup?: string;
  weightKg: number;
  lastDonationDaysAgo?: number;
  nationalIdHash: string;
  cniFrontKey?: string;
  cniBackKey?: string;
  consentLaw2010_013: boolean;
  medicalChecklist?: {
    noRecentFeverOrAntimalarial28d: boolean;
    weightAtLeast50KgAndNoMajorSurgery6m: boolean;
    noTattoosPiercingsScarification6m: boolean;
    noChronicHepBCOrUncontrolledHypertension: boolean;
  };
  selfReportedFlags?: string[];
  locale?: 'en' | 'fr';
}

export interface DonorValidationResult {
  status: 'APPROVED' | 'TEMPORARY_DEFER' | 'MANUAL_REVIEW';
  reasons: string[];
  cooldownDaysRemaining: number;
  agentTraceId: string;
}

function computeAge(dobIso: string): number {
  const dob = new Date(dobIso);
  const now = new Date();
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const m = now.getUTCMonth() - dob.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < dob.getUTCDate())) {
    age--;
  }
  return age;
}

export class AgenticValidatorService {
  async validateDonor(input: DonorValidationInput): Promise<DonorValidationResult> {
    const reasons: string[] = [];
    const age = computeAge(input.dateOfBirth);

    if (!input.consentLaw2010_013) reasons.push('MISSING_CONSENT_2010_013');
    if (age < 18 || age > 65) reasons.push('AGE_OUT_OF_RANGE');
    if (input.weightKg < 50) reasons.push('WEIGHT_BELOW_50KG');
    if (!input.cniFrontKey || !input.cniBackKey) reasons.push('MISSING_CNI_DOCUMENTS');

    const checklist = input.medicalChecklist;
    if (
      checklist &&
      (!checklist.noRecentFeverOrAntimalarial28d ||
        !checklist.weightAtLeast50KgAndNoMajorSurgery6m ||
        !checklist.noTattoosPiercingsScarification6m ||
        !checklist.noChronicHepBCOrUncontrolledHypertension)
    ) {
      reasons.push('MEDICAL_CHECKLIST_FLAG');
    }

    const baselineInterval = input.biologicalSex === 'FEMALE' ? 84 : 56;
    const cooldownDaysRemaining =
      input.lastDonationDaysAgo !== undefined
        ? Math.max(0, baselineInterval - input.lastDonationDaysAgo)
        : 0;

    if (cooldownDaysRemaining > 0) reasons.push('COOLDOWN_ACTIVE');

    const hasFlags = (input.selfReportedFlags?.length ?? 0) > 0;

    let status: DonorValidationResult['status'] = 'APPROVED';
    if (!input.consentLaw2010_013 || hasFlags || reasons.includes('MISSING_CNI_DOCUMENTS')) {
      status = 'MANUAL_REVIEW';
    } else if (reasons.length > 0) {
      status = 'TEMPORARY_DEFER';
    }

    return {
      status,
      reasons,
      cooldownDaysRemaining,
      agentTraceId: `agent_${Date.now()}`,
    };
  }
}