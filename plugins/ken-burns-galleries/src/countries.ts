/** ISO code | short label | names people type into Stash's country field */
const TABLE = `GB|UK|united kingdom,uk,great britain,england,scotland,wales,northern ireland,gb
US|USA|united states,united states of america,usa,us,america
CA|Canada|canada
AU|Australia|australia
NZ|New Zealand|new zealand
IE|Ireland|ireland
FR|France|france
DE|Germany|germany,deutschland
ES|Spain|spain,españa
IT|Italy|italy,italia
PT|Portugal|portugal
NL|Netherlands|netherlands,the netherlands,holland
BE|Belgium|belgium
CH|Switzerland|switzerland
AT|Austria|austria
SE|Sweden|sweden
NO|Norway|norway
DK|Denmark|denmark,danmark
FI|Finland|finland
IS|Iceland|iceland
PL|Poland|poland
CZ|Czechia|czech republic,czechia,czech
SK|Slovakia|slovakia
HU|Hungary|hungary
RO|Romania|romania
BG|Bulgaria|bulgaria
GR|Greece|greece
TR|Turkey|turkey,türkiye
RU|Russia|russia,russian federation
UA|Ukraine|ukraine
BY|Belarus|belarus
LT|Lithuania|lithuania
LV|Latvia|latvia
EE|Estonia|estonia
HR|Croatia|croatia
RS|Serbia|serbia
SI|Slovenia|slovenia
BA|Bosnia|bosnia and herzegovina,bosnia
JP|Japan|japan
KR|South Korea|south korea,korea,republic of korea
CN|China|china
TW|Taiwan|taiwan
HK|Hong Kong|hong kong
TH|Thailand|thailand
VN|Vietnam|vietnam,viet nam
PH|Philippines|philippines
ID|Indonesia|indonesia
MY|Malaysia|malaysia
SG|Singapore|singapore
IN|India|india
BR|Brazil|brazil,brasil
AR|Argentina|argentina
CL|Chile|chile
CO|Colombia|colombia
MX|Mexico|mexico,méxico
VE|Venezuela|venezuela
PE|Peru|peru
CU|Cuba|cuba
DO|Dominican Republic|dominican republic
ZA|South Africa|south africa
EG|Egypt|egypt
IL|Israel|israel
AE|UAE|united arab emirates,uae`;

const BY_ALIAS = new Map<string, { iso: string; label: string }>();
for (const line of TABLE.split("\n")) {
  const [iso, label, aliases] = line.split("|");
  for (const a of aliases.split(",")) BY_ALIAS.set(a.trim(), { iso, label });
}

export interface CountryInfo { flag: string; label: string }

const flagOf = (iso: string) =>
  String.fromCodePoint(...[...iso.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));

/** "United Kingdom" -> { flag: "🇬🇧", label: "UK" }. Unknown names are kept as typed, without a flag. */
export function countryInfo(raw?: string | null): CountryInfo | null {
  const name = (raw ?? "").trim();
  if (!name) return null;
  const hit = BY_ALIAS.get(name.toLowerCase());
  if (hit) return { flag: flagOf(hit.iso), label: hit.label };
  if (/^[a-z]{2}$/i.test(name)) return { flag: flagOf(name), label: name.toUpperCase() };
  return { flag: "", label: name };
}
