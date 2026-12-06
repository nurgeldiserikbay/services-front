export class AccountSessionTransportUnavailable extends Error {}
export class AccountSessionUnauthorized extends AccountSessionTransportUnavailable {}
export type AccountSessionTransportOptions={
 baseUrl:string;production?:boolean;accountBearer:string;transport?:typeof fetch;
};
export type AccountSessionInventory={
 items:Array<{id:string;deviceLabel:string|null;lastUsedAt:string|null;expiresAt:string;current:boolean}>;
};
export function listBackendAccountSessions(
 options:AccountSessionTransportOptions,
):Promise<AccountSessionInventory>;
export function revokeBackendAccountSession(
 options:AccountSessionTransportOptions,
):Promise<true>;

export function revokeBackendAccountSessionById(
 options:AccountSessionTransportOptions&{sessionId:string},
):Promise<true>;

export function readBackendAccountMe(options:AccountSessionTransportOptions):
 Promise<{user_id:string;person_id:string}>;

export type OwnProfessionalProfile={id:string;profession_id:string;lifecycle_status:'draft'|'published'|'paused'|'archived';slug:string;title:string|null;about:string|null;version:number;offers:Array<{id:string;title:string;delivery_mode:string;price_label:string|null}>};
export function listBackendProfessionalProfiles(options:AccountSessionTransportOptions):Promise<OwnProfessionalProfile[]>;

export function createBackendProfessionalProfile(options:AccountSessionTransportOptions&{professionId:string;idempotencyKey:string}):Promise<'created'|'conflict'>;

export type ProfessionalEdit={title?:string;about?:string};
export function validProfessionalEdit(body:unknown):body is ProfessionalEdit;
export function updateBackendProfessionalProfile(options:AccountSessionTransportOptions&{id:string;version:number;body:ProfessionalEdit}):Promise<'updated'|'conflict'>;

export type ProfessionalProfilePreview={
 id:string;slug:string;profession_id:string;
 lifecycle_status:'draft'|'published'|'paused'|'archived';
 draft:{title:string|null;about:string|null;version:number};
 published:{title:string|null;about:string|null;version:number}|null;
};
export function readBackendProfessionalProfilePreview(options:AccountSessionTransportOptions&{profileId:string}):Promise<ProfessionalProfilePreview>;

export function publishBackendProfessionalProfile(options:AccountSessionTransportOptions&{id:string;version:number}):Promise<'published'|'conflict'>;
export function submitBackendProfessionalProfileModeration(options:AccountSessionTransportOptions&{id:string;version:number}):Promise<'submitted'|'conflict'>;

export type AppealableRejection={decision_id:string;profile_id:string;profile_version:number};
export function readBackendAppealableProfileRejection(options:AccountSessionTransportOptions&{id:string}):Promise<AppealableRejection|null>;
export function requestBackendProfessionalProfileAppeal(options:AccountSessionTransportOptions&{id:string;version:number;decisionId:string}):Promise<'submitted'|'conflict'>;

export type CustomerCompletionTransportResult=
 |{kind:'completed';id:string;version:number}
 |{kind:'conflict'}
 |{kind:'not_found'};
export function completeBackendCustomerRequest(options:AccountSessionTransportOptions&{
 requestId:string;version:number;
}):Promise<CustomerCompletionTransportResult>;

export type CustomerRequestSummary={id:string;state:'pending'|'accepted'|'declined'|'cancelled_by_customer'|'cancelled_by_provider'|'cancelled_mutual'|'completed'|'expired';version:number;created_at:string};
export type CustomerRequestInventory={items:CustomerRequestSummary[];next_cursor:string|null};
export function listBackendCustomerRequests(options:AccountSessionTransportOptions&{cursor?:string|null}):Promise<CustomerRequestInventory>;

export type ScheduleProposalBody={start_at:string;end_at:string;timezone:string;local_start_at:string;utc_offset_seconds:number};
export type ScheduleReceipt={id:string;request_id:string;revision:number;status:'proposed'|'confirmed'|'declined';initiator:'customer'|'seller';start_at:string;end_at:string;timezone:string;request_version:number;replayed:boolean;confirmed_at?:string;cancellation_deadline_at?:string};
type ScheduleTransportOptions=Omit<AccountSessionTransportOptions,'accountBearer'>&({accountBearer:string;guestCapability?:never}|{guestCapability:string;accountBearer?:never});
export function mutateBackendAccountSchedule(options:ScheduleTransportOptions&{
 requestId:string;version:number;key:string;
}&({action:'propose';body:ScheduleProposalBody;proposalId?:never}|{action:'confirm'|'decline';proposalId:string;body?:never})):Promise<{kind:'ok';receipt:ScheduleReceipt}|{kind:'conflict'|'not_found'}>;
export type ActiveScheduleProposal={id:string;revision:number;initiator:'customer'|'seller';start_at:string;end_at:string;timezone:string;can_resolve:boolean};
export type ActiveScheduleView={request_id:string;request_version:number;actor:'customer'|'seller';can_propose:boolean;proposal:ActiveScheduleProposal|null};
export function readBackendActiveSchedule(options:ScheduleTransportOptions&{requestId:string}):Promise<ActiveScheduleView>;

export function createBackendProfessionalOffer(options:AccountSessionTransportOptions&{profileId:string;definitionId:string;title:string;idempotencyKey:string;deliveryMode?:OfferDeliveryMode;cityId?:string|null}):Promise<{kind:'created';id:string}|{kind:'conflict'|'not_found'}>;

export type OwnProfessionalOffer={id:string;definition_id:string;title:string;status:'draft'|'published'|'paused'|'archived';revision:number;delivery_mode:'online'|'at_location'|'at_customer'|'hybrid';price_label:string|null};
export type OwnProfessionalOfferPage={items:OwnProfessionalOffer[];next_cursor:string|null};
export function listBackendProfessionalOffers(options:AccountSessionTransportOptions&{profileId:string;cursor?:string|null}):Promise<OwnProfessionalOfferPage>;

export type DraftOfferEdit={title?:string;price_label?:string|null};
export function validDraftOfferEdit(body:unknown):body is DraftOfferEdit;
export function updateBackendProfessionalOffer(options:AccountSessionTransportOptions&{profileId:string;offerId:string;revision:number;body:DraftOfferEdit}):Promise<{kind:'updated';id:string;revision:number}|{kind:'conflict'|'not_found'}>;

export type OfferWithdrawalAction='pause'|'archive';
export function withdrawBackendProfessionalOffer(options:AccountSessionTransportOptions&{profileId:string;offerId:string;revision:number;action:OfferWithdrawalAction}):Promise<{kind:'updated';id:string;revision:number;status:'paused'|'archived'}|{kind:'conflict'|'not_found'}>;

export type OfferActivationAction='publish'|'resume';
export function activateBackendProfessionalOffer(options:AccountSessionTransportOptions&{profileId:string;offerId:string;revision:number;action:OfferActivationAction}):Promise<{kind:'updated';id:string;revision:number;status:'published'}|{kind:'conflict'|'not_found'}>;

export type OfferModerationSubmission={case_id:string;offer_id:string;offer_revision:number;state:'triage'|'in_review'|'decision'};
export function submitBackendOfferModeration(options:AccountSessionTransportOptions&{profileId:string;offerId:string;revision:number}):Promise<{kind:'submitted';receipt:OfferModerationSubmission}|{kind:'conflict'|'not_found'}>;

export type OfferModerationStatus={offer_id:string;offer_revision:number;state:'not_submitted'|'pending'|'approved'|'rejected'|'closed_without_decision'|'stale_pending'};
export function readBackendOfferModerationStatus(options:AccountSessionTransportOptions&{profileId:string;offerId:string}):Promise<OfferModerationStatus>;

export type OrganizationOfferModerationSubmission=Omit<OfferModerationSubmission,'state'>&{state:'triage'|'in_review'|'decision'};
export function createBackendOrganizationOffer(options:AccountSessionTransportOptions&{organizationId:string;definitionId:string;title:string;idempotencyKey:string;deliveryMode?:OfferDeliveryMode;cityId?:string|null}):Promise<{kind:'created';id:string}|{kind:'conflict'|'not_found'}>;
export function listBackendOrganizationOffers(options:AccountSessionTransportOptions&{organizationId:string;cursor?:string|null}):Promise<OwnProfessionalOfferPage>;
export function updateBackendOrganizationOffer(options:AccountSessionTransportOptions&{organizationId:string;offerId:string;revision:number;body:DraftOfferEdit}):Promise<{kind:'updated';id:string;revision:number}|{kind:'conflict'|'not_found'}>;
export function withdrawBackendOrganizationOffer(options:AccountSessionTransportOptions&{organizationId:string;offerId:string;revision:number;action:OfferWithdrawalAction}):Promise<{kind:'updated';id:string;revision:number;status:'paused'|'archived'}|{kind:'conflict'|'not_found'}>;
export function activateBackendOrganizationOffer(options:AccountSessionTransportOptions&{organizationId:string;offerId:string;revision:number;action:OfferActivationAction}):Promise<{kind:'updated';id:string;revision:number;status:'published'}|{kind:'conflict'|'not_found'}>;
export function submitBackendOrganizationOfferModeration(options:AccountSessionTransportOptions&{organizationId:string;offerId:string;revision:number}):Promise<{kind:'submitted';receipt:OrganizationOfferModerationSubmission}|{kind:'conflict'|'not_found'}>;
export function readBackendOrganizationOfferModerationStatus(options:AccountSessionTransportOptions&{organizationId:string;offerId:string}):Promise<OfferModerationStatus>;

export type OwnOrganizationPage={items:Array<{id:string;name:string;status:'draft'|'active'}>;next_cursor:string|null};
export function listBackendOrganizations(options:AccountSessionTransportOptions&{cursor?:string|null}):Promise<OwnOrganizationPage>;

export type CustomerReviewBody={target:'professional'|'organization';rating:number;comment?:string};
export function validCustomerReviewBody(body:unknown):body is CustomerReviewBody;
export function submitBackendCustomerReview(input:{baseUrl:string;production?:boolean;accountBearer:string;requestId:string;body:CustomerReviewBody;transport?:typeof fetch}):Promise<{kind:'submitted';id:string;target:CustomerReviewBody['target']}|{kind:'invalid'|'not_found'|'conflict'}>;

export type CustomerReviewEligibility={state:'eligible'|'submitted';target:CustomerReviewBody['target']}|{state:'unavailable';target:null};
export function readBackendCustomerReviewEligibility(options:AccountSessionTransportOptions&{requestId:string}):Promise<CustomerReviewEligibility>;

export type ReviewReportBody={reason_code:'PERSONAL_DATA'|'ABUSE'|'SPAM'|'UNVERIFIED_EXPERIENCE'|'IRRELEVANT_CONTENT'};
export function validReviewReportBody(body:unknown):body is ReviewReportBody;
export function submitBackendReviewReport(options:AccountSessionTransportOptions&{reviewId:string;body:ReviewReportBody}):Promise<{kind:'submitted';id:string}|{kind:'invalid'|'not_found'|'conflict'}>;

export type OfferDeliveryMode='online'|'at_location'|'at_customer'|'hybrid';
export function offerDeliveryFields(deliveryMode:unknown,cityId:unknown):Record<string,never>|{delivery_mode:Exclude<OfferDeliveryMode,'online'>;city_id:string}|null;
