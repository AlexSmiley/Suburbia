package com.powerledger.suburbia.service.repository;

import com.powerledger.suburbia.models.Postcode;
import java.util.List;
import org.springframework.data.repository.CrudRepository;

public interface PostcodeRepository extends CrudRepository<Postcode, String> {

  List<Postcode> findByPostcodeBetween(String from, String to);
}
