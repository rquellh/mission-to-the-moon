/**
 * The person who stands beside the rockets in "Three rockets", for scale:
 * a plain shape, built here (the kit has no people).
 */
import { CapsuleGeometry, Group, Mesh, MeshStandardMaterial, SphereGeometry } from 'three';

/** The person beside the rockets, meters: an illustration for scale, not a cited height. */
export const PERSON_HEIGHT = 1.8;

/** A person to compare with: a body and a head, standing with their feet at the origin. */
export function createPerson(): Group {
  const personMaterial = new MeshStandardMaterial({ color: 0xd9d4ca, roughness: 0.8 });
  const person = new Group();
  const head = 0.13;
  const bodyRadius = 0.2;
  const bodyLength = PERSON_HEIGHT - 2 * head - 2 * bodyRadius - 0.02;
  const body = new Mesh(new CapsuleGeometry(bodyRadius, bodyLength, 4, 10), personMaterial);
  body.position.y = bodyRadius + bodyLength / 2;
  const headMesh = new Mesh(new SphereGeometry(head, 16, 12), personMaterial);
  headMesh.position.y = PERSON_HEIGHT - head;
  person.add(body, headMesh);
  return person;
}
