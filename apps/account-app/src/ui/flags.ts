/**
 * Regionsflaggen (Spezifikation 3.5).
 *
 * Die Bilder liegen als PNG-Data-URI **im Bundle**: die CSP erlaubt bereits
 * `img-src 'self' data:`, damit gibt es keinen Dritten, keinen zusätzlichen
 * Request und keine Abhängigkeit von einem externen CDN.
 *
 * Quelle: `https://flagcdn.com/40x30/<code>.png` (Flaggen sind gemeinfrei).
 * Die Region „Welt (übrige Regionen)" hat keinen ISO-3166-Code — flagcdn
 * antwortet dort mit 404. Deshalb steht an dieser Stelle `un` (Flagge der
 * Vereinten Nationen), die dieselbe Globus-Optik trägt.
 *
 * Neu erzeugen (40×30 PNG herunterladen, Base64 einsetzen):
 *   Invoke-WebRequest https://flagcdn.com/40x30/eu.png -OutFile eu.png
 *   [Convert]::ToBase64String([IO.File]::ReadAllBytes("eu.png"))
 */
import type { RegionCode } from "../regions";

const FLAG_BASE64: Readonly<Record<RegionCode, string>> = {
  eu: "iVBORw0KGgoAAAANSUhEUgAAACgAAAAeCAMAAABpA6zvAAAAz1BMVEVHcEwAIm0AIGsAG2MAJnIFMX0CMn8AIW0BNIUCPo4AJHIAJW4AJHECPI0BP44BMIEAJHIAG2MAKHkDOYkSRpUDR5UBOIgAL5QALZEAM5oAJoUAMJcAK44AN50AQKIAOZ4AKYwAQ6UAMpgAO58AKIgANZsAH2sARqcANpwAPaAAJnsCMYkASqkBOZECP5MFNogAGmEAI4IAInQoRnoEQ5kAIYAAK4ALR5lHWmlsdlokUYv4yQNZZ2AzWIEYPoe0oS6gkDaHf0KOjUfqvgyChE50PlCrAAAAF3RSTlMArdeEByJFw9KMZjBXr7vq6pryZB2++TT7g7kAAAH7SURBVDjLbdR3m6IwEAbwWLFvuSIqCgp6GyJlCStFxfr9P9MlmQRZ7+bv3/POJAxBiNXPdrc7HI1Gw273R7uF/q3mQEOo1e34qjwvCILfnSH3TYX6vdq766JfcRwn2+32D6/lcoFBB4S8dHi97ES5SKjSMckL2ybjBGo8W80cBb+xPMHYtk3TnM/nH+vJZDWbORHyk6rL7wucnE6JdB9rcGMO49KxsOP+gHGWMXaUccKNdwJW2uZ5btsYm/bhlkKccADLuDzD5XB5Vog4cLqE4PD1dlRnENOtORNOQunw8RhX2ITeqWDMGe4Geb5yjyuBQxT7DOJ0Q0Hh7DipMDadV1DlOAz8JcTF51NcYTPVljtLQHCmeb0+s0I5Ab0FTDf3fXGGR1pxvhCdM8uJOJROnYEz2fWcGeAklG49SRmrDMe7ggOo3Pp+o4o9uWkUIuLZak3SzKsyknImHEBTrQn/roFkLI7eLsoJSOR2iq70ophhkZRKNv1kcEdKx8Lo/qDr/E4MCmngAMpth6srqB5cUmKxfay4rw2Hctsfw51PxKKHoOIAfnN8uIBCV8mYk3A1Nhz254qaOg5Tz+4rZBDIa13TtPprtGEVRZH7OZ0qF23CMNSQ677Xev3y/Wi1e41affMohsJ6o4+QNmj+51Xi/q3GmtTeGgPxbP0FojGY42BUVigAAAAASUVORK5CYII=",
  us: "iVBORw0KGgoAAAANSUhEUgAAACgAAAAeCAMAAABpA6zvAAABnlBMVEVHcEyOFTeOFjePFDaeIEUSP2h4DCaHETCNGTmMFTWKGzdxFDKFES94DCYRP2h2DSt7DScSPGWTGDp4DCUVPWUTQmsXRm4aRmoZRm6aHkVyCyJvCSCXIECeJkv///+sFTuwFz+zGEGnEzYURXQSQW+2HUcOO2r+/v4kU34dTHgbSHW1GkSPEzOiETGIoLfXiZ5/DSgQP2oMN2PeobD9+vvjsL2VEzWeGDxdfZyDEC2+QWHqv8scRG7JYXxXdZXv0Ni5MFbAR2fnusbhpbW5IEvNbYbSeJFIa4779fbFUG9NcZPm6OtqhaI8YYjhrLnJWngvV37w1dy0K0/ty9RzCyL25OnWhJqZG0DZjqLNc4nP0teqO1jh3+D47O+5Olo3W4Ldm60cO2noxc67vsPz3+TLZoGkG0P68fOqI0Z2j6knVoDak6XTjZ2sR1++W3KNDy3FaX4gT3vVfZXJdonls8DHyMltiaaxJUcmT3hAZ4yBmbLz3OK4go/PfpKsZ3q9mKOaWWnWv8V6DCbYmqmHJDusqba1T2gXMmGifYaukZfRt43jAAAAHnRSTlMAydft/ryEZkJaCQQwu40fr6mtmnFRLB3aidm+ICKAmS+jAAADbElEQVQ4y2WU91viWBSGL4p11FFntu8ikkISECahmtCR3qv0Kr3aC5bpu/tf700AV595f8iTm5zkfOe751wAIL/89H5rZ2lpaWdn6/3qX2/AD6yviQD4eetXmrbQpg7uiTKeqlgsXtj9bW31z3n8+sbK7qJSCZZuaL+f8hMEcdslT/0mn63dFB/zLC6IRKKFRb1eqTd8fwJksEsQKsToQTpI9w49lUiKibC6YY83m00DT7PUcBYDlwBFVARJXCGkCjWG0CBZlMxoTay1C4d14uUXnz4COkoZ/ZSnS5AegiJvq0c2nyujs7Ykz3gTatYwAlSQOIV/s9wiQZTo4NUjAQyLsxGz2+1uREoKqXRP/AhoVHVKkVcIpaItITx4o504Km6fDcMwBWR/f18qtbkuCpcAjyJGPxKKEoifpG5C1DSdvBXjnD21Wp1x1opyiaRwD0zGLkmpUE8IMeLkFV5lI2cVLqWVvMDLZcWHgKFVJIV0YPE4n7qK8SiO2Eg2reFRu1jp3p4+D5goavSg5SiB+inqpmyqOdNmFhPUQXmwDkjp4dMlMFmisBA8VEYtuCnImIRk2gmnSWfNEZ/P7FLrUlDjN8DgdxSCdlD0jrGEmGAVmhjzyiWvaIUHUGOZNnrwMo7TDI0z5b/5pAqbL5sJc4lUKmXlNA/2PZn+EKbGKYuqngvw5Orf0g0Wk0rn6iAySOm+DhhjTvs6kUR+wlXOzPa4EBu3uzQn8kIdXAYkWqvzrGGH+MzuXvj/bZYL8HfF+68gp3PbsOmG7c8sifuyPZ21OE2kTTn632WjzyDfPMJskTONjuM4ZyUNG3EuTnptY0vtPdnBwYFs8C84zmdir91oJcLQ8+tpGRDb2FmEGp8CUEzK4VQLHeCIteZfeU9iDocjMdHOGjdXuHDZFLP9mpXZu3jpudbaH4yS4LENq8DYiGvapddz767Z4XicPh8PS7xI5Uegb/p61hdOtqxwtNi2oO5gSnsYztXBY014HUvodI5E7Hm0igndl8x5Ntv/4pjAZeEfkAukKua4QQ/HVwkvhvzwQVMrvrJBWzv/mgRPA4MSMpv2Q4HR6Dg/PO9XwuGwpj8eKD8kk38AGLO7srE+Oz/evF1dWd5eOPzwzOdkMvn78gYAorX1Hw8lIf7d9ubm5va75bW3/KP/AGep/n3mmTp6AAAAAElFTkSuQmCC",
  world: "iVBORw0KGgoAAAANSUhEUgAAACgAAAAeCAMAAABpA6zvAAAAwFBMVEVHcEwAb6QCk70EhbYAeq0ClL8CibcAZpwBhrYAZ5wBd6gCkLwAZZcAdqkBi7kAeq0LjrwBfrAAltgBoNwAj9QApd4Aq+EAntsAjNIAo90AnNoAktUAh9AAmdkAlNYAreIwsOEAod0Ap98Apt8AbqQAqeAAjr5TvOaZ1/AAlcIBmtkAgbQ/teMAdq4AZJoAe7MAiMIAn88fp94Agb4hrOGp3fIAibhpxOkAl8t1yuuDzu0Akcj4/P6N0+604vTM6/hw4D+nAAAAEnRSTlMA14QwyLpcttCLRaQiZuXuH6sYnElgAAACEklEQVQ4y23U6XaqMBQFYByqdW5BqngdYlESNQgCaQShvv9b3ZOEgK66+cf61s4IhgH56DQHb5DBoNnpfxgv0mkbRqs5Puh4Mu/PvjX6nASB8XY4XC77r83mC7Lf29blevB+RMbvIuMTxAsD43DZiCi233+LuIJfb54XwnO7HheLCj4613VtiONsIZZlzWYAfQX/Mlsz6Y4lVE6N+sBUnXArBWsnmeM4D3XSKVg51/3GOEEJpciWrHImQO8iXDm7jCCUIIqTKEIlk86MBdR1to0ZTxBCFKFfioqorAO3jncS6tmlBEcJBZiwFGWprjPXJZRbLFZRsAQGJhxnOI0wwZX7J+C1ctuCwPxInpKcoYgyvtJOQ7fcuZSg7M55ynJGETQqBm6qoHbbNKVpThD+vSNYdlFUTsCfq3aWlTBQRXLP8zSyKMOCSTcNBKycZWWEU+jKoDbhBFduXkJHn6tFCEcWQnxBcZatSjadz4OzgE59rogwjKA04ozh2ino6GsiDiJKGcE8yxijwLRbCnirr5M8sCMyTZ7xqGbz5dI/G6fbw7WTGyy3ZP3kFCxvsXZrtVbJtNNQ1h2ruicmXQkfhl2/dgrOFuYtDGPx/cZxGM7/smW8AxiGpyDwJ412u92Y+DuIHwRxuKxc7O/O565xCiafo1b1/xj2R71uY1fnDGn0hobR7rz6KQnf64r0ev2hePMfBV2NqKfkgpcAAAAASUVORK5CYII=",
};

/** Fertige Data-URI für `img-src`-taugliche Ausgabe. */
export function flagDataUri(code: RegionCode): string {
  return `data:image/png;base64,${FLAG_BASE64[code]}`;
}

export interface FlagOptions {
  /** Anzeigehöhe in CSS-Pixeln; die Breite folgt dem 4:3-Format (40×30). */
  height?: number;
  className?: string;
}

/**
 * Rendert die Flagge als `<img>`. Rein dekorativ: die Bedeutung trägt immer der
 * Text daneben, deshalb `alt=""` und `aria-hidden="true"`.
 */
export function regionFlagImg(code: RegionCode, options: FlagOptions = {}): string {
  const height = options.height ?? 15;
  const width = Math.round((height * 40) / 30);
  const className = options.className ?? "flag";

  return (
    `<img class="${className}" src="${flagDataUri(code)}" alt="" aria-hidden="true"` +
    ` width="${width}" height="${height}" decoding="async">`
  );
}
