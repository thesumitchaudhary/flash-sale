import { userRepository } from "./user.repository.js";

export const userService = {
  async listUsers() {
    const users = await userRepository.findAll();
    return users.sort((left, right) => {
      const leftIndex = Number(left.id.replace("user-", ""));
      const rightIndex = Number(right.id.replace("user-", ""));
      return leftIndex - rightIndex;
    });
  },
};
