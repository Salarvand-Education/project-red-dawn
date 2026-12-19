import {BoxGeometry, Mesh, MeshStandardMaterial} from 'three';
const body=new BoxGeometry(.62,.98,.52);
const helmet=new BoxGeometry(.54,.48,.55);
const pack=new BoxGeometry(.40,.57,.23);
const boot=new BoxGeometry(.24,.46,.37);
const materials=[0xee9d4a,0x35c8b7,0xe0c866].map(color=>new MeshStandardMaterial({color,roughness:.69}));
const visor=new MeshStandardMaterial({color:0x242c37,roughness:.4,metalness:.32});
export function crewAvatar(seat) {
  const suit=new Mesh(body,materials[seat-1]??materials[0]);
  suit.name=`Crew explorer ${seat}`;
  const head=new Mesh(helmet,visor), backpack=new Mesh(pack,visor);
  const left=new Mesh(boot,visor), right=new Mesh(boot,visor);
  head.position.y=.72;
  backpack.position.set(0,.04,.31);
  left.position.set(-.16,-.63,0);
  right.position.set(.16,-.63,0);
  suit.add(head,backpack,left,right);
  return suit;
}
