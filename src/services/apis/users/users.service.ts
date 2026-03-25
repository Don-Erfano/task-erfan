import { AxiosResponse } from "axios";
import { AbstractAPI, INetworkResponse, User, UsersResponse } from "@/services";

export class UsersService extends AbstractAPI {
  constructor() {
    super(`/users`);
  }

  /**
   * get all users
   */
  public async getUsers(): Promise<
    AxiosResponse<INetworkResponse<UsersResponse>>
  > {
    return this.get<INetworkResponse<UsersResponse>>();
  }

  /**
   * get user by id
   */
  public async getUserById(id: number): Promise<AxiosResponse<User>> {
    return this.get<User>(`/${id}`);
  }
}
