export type EvaluationGrade='S'|'A'|'B'|'C'|'D'
export type Level='사원'|'대리'|'과장'|'차장'|'부장'|`G${number}`
export interface HRAppraisalRecord {
 id:string; memberId:string; year:number;
 firstHalfGrade:EvaluationGrade|''; secondHalfGrade:EvaluationGrade|''; competencyGrade:EvaluationGrade|'';
 achievementOverrides?:Partial<Record<'firstHalfGrade'|'secondHalfGrade',boolean>>;
 achievementSources?:Partial<Record<'firstHalfGrade'|'secondHalfGrade',string>>
}
export interface PromotionCriteriaRow {fromLevel:Level;toLevel:Level;tenureYears:number;requiredScore:number}
export interface TeamMember {name:string;auxScores?:{position?:number;reward?:number;tenure?:number;education?:number}}
export interface TeamProfile {hrAppraisals:HRAppraisalRecord[];simulationAppraisals?:HRAppraisalRecord[];appraisalSeparationBackup?:HRAppraisalRecord[]}
