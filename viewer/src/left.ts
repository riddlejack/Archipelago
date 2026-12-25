// Which countries drive on the left; LEFT in photocopy/traffic_tables.py.
const LEFT = new Set(('GB IE IM JE GG MT CY AU NZ JP HK MO TH MY SG ID BN TL PG IN PK BD LK NP BT MV ZA NA BW ZW ZM MZ MW TZ KE UG LS SZ MU SC '
  + 'JM BB TT BS GD LC VC DM KN AG AI VG VI MS KY TC BM GY SR FK SH FJ TO WS TV KI SB NR CK NU TK PN CX CC NF').split(' '));
export const drivesLeft = (cc: string | undefined): boolean => LEFT.has((cc ?? '').toUpperCase());
