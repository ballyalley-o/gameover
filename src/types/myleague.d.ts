declare type MyLeagueFilterType = {
  name?: string
}

declare type MyLeagueTeamFilterType = {
  name?: string
  key ?: string
  city?: string
}

declare type OwnerTeamInputType = {
  teamId ?: string
  teamKey?: string
}

declare type CreateMyLeaguePayloadType = {
  name             : string
  ownerUserId     ?: string
  isPrivate       ?: boolean
  draftStartAt    ?: string | Date
  seasonStartAt   ?: string | Date
  includeBaseTeams?: boolean
  cpuTeamCount    ?: number
  rosterSize      ?: number
  maxUser         ?: number
  teamCount       ?: number
  ownerTeam       ?: OwnerTeamInputType
}

declare type DraftOptionType = {
  startNow        ?: boolean
  rosterSize     ?: number
  positionTargets?: Partial<Record<PlayerPositionType, number>>
  starThreshold  ?: number
  maxStarsPerTeam?: number
  bonusStarTeams ?: number
  draftVariance  ?: number
}

declare type DraftPlayerType = {
  id       : string
  overall  : number
  positions: PlayerPositionType[]
  isStar   : boolean
}

declare type MyLeagueStatusType           = 'pending' | 'active' | 'locked' | 'finished'
declare type MyLeagueMembershipRole       = 'owner' | 'member'
declare type MyLeagueMembershipStatus     = 'pending' | 'accepted' | 'declined' | 'expired'
declare type MyLeagueMembershipSource     = 'invite' | 'request' | 'system'
declare type MyLeagueMembershipActionType = 'accept' | 'decline'