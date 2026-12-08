import { SetMetadata } from '@nestjs/common';
import { ROLES_KEY } from '../constants/metadata.constants';
import { RoleName } from '../enums/role.enum';

export const Roles = (...roles: RoleName[]): MethodDecorator & ClassDecorator =>
  SetMetadata(ROLES_KEY, roles);
