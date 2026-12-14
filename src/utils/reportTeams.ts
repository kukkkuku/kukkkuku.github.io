export function canonicalReportTeam(value:string):string{
  const raw=value.replace(/\s+/g,' ').trim()
  const key=raw.replace(/\s/g,'').replace(/팀$/,'').toLowerCase()
  const aliases:Record<string,string>={해브:'해외브랜드디자인',해외:'해외브랜드디자인',해외브랜드디자인:'해외브랜드디자인',국브:'국내브랜드디자인',국내:'국내브랜드디자인',국내브랜드디자인:'국내브랜드디자인',브컴:'브랜드커뮤니케이션',브랜드커뮤니케이션:'브랜드커뮤니케이션',oneplatform:'One Platform',oneplatformt:'One Platform',oneproduct:'One Product',product:'One Product',platform:'One Platform',pms:'One Platform',pms디자인:'One Platform'}
  return aliases[key]??raw
}
